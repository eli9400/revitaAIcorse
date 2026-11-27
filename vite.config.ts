import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import {
  createReadStream,
  readFileSync,
  statSync,
  realpathSync,
} from "node:fs";
import { resolve, relative, isAbsolute, basename } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

type Asset = { path: string; type: string; lesson: number | null };
type Manifest = {
  root: string;
  orderConfirmed: boolean;
  videos: (Asset & {
    durationSeconds: number | null;
    thumbnail: string | null;
  })[];
  resources: Asset[];
};
const output = "course-content-local";
const types: Record<string, string> = {
  mp4: "video/mp4",
  jpg: "image/jpeg",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
};
function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  rootPath: string,
  path: string,
  type: string,
  download = false,
) {
  const root = realpathSync(rootPath);
  const file = realpathSync(resolve(root, path));
  const rel = relative(root, file);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw Error();
  const stat = statSync(file);
  if (!stat.isFile() || !stat.size) throw Error();
  const { size } = stat;
  const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) {
    res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
    return;
  }
  res.writeHead(range ? 206 : 200, {
    "Content-Type": types[type] ?? "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Accept-Ranges": "bytes",
    "Content-Length": end - start + 1,
    ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
    ...(download
      ? {
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(basename(path)).replace(/'/g, "%27")}`,
        }
      : {}),
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const stream = createReadStream(file, { start, end });
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}
export default defineConfig(({ mode }) => {
  const config = loadEnv(mode, process.cwd(), "VITE_");
  const site = config.VITE_SITE_URL ? new URL(config.VITE_SITE_URL).origin : "";
  return {
    server: {
      strictPort: true,
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/course-content-local/**",
          "**/revita-course-materials/**",
        ],
      },
    },
    plugins: [
      react(),
      tailwind(),
      {
        name: "site-metadata",
        transformIndexHtml(html) {
          return site
            ? html.replace(
                "</head>",
                `<link rel="canonical" href="${site}/"><meta property="og:url" content="${site}/"></head>`,
              )
            : html;
        },
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "robots.txt",
            source: site
              ? `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /dashboard\nDisallow: /checkout\nDisallow: /profile\nDisallow: /course/\nSitemap: ${site}/sitemap.xml\n`
              : "User-agent: *\nDisallow: /\n",
          });
          if (site)
            this.emitFile({
              type: "asset",
              fileName: "sitemap.xml",
              source: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site}/</loc></url></urlset>`,
            });
        },
      },
      {
        name: "local-course-content",
        configureServer(server) {
          if (config.VITE_SUPABASE_URL && config.VITE_SUPABASE_PUBLISHABLE_KEY)
            return;
          server.middlewares.use("/__course-local", (req, res) => {
            if (
              !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
                req.socket.remoteAddress ?? "",
              ) ||
              !["GET", "HEAD"].includes(req.method ?? "") ||
              req.headers["sec-fetch-site"] === "cross-site"
            ) {
              res.writeHead(403).end();
              return;
            }
            try {
              const manifest: Manifest = JSON.parse(
                readFileSync(output + "/manifest.json", "utf8"),
              );
              if (!manifest.orderConfirmed) throw Error();
              const [, kind, index] = new URL(
                req.url ?? "/",
                "http://localhost",
              ).pathname.split("/");
              if (kind === "catalog") {
                res
                  .writeHead(200, {
                    "Content-Type": "application/json",
                    "Cache-Control": "no-store",
                  })
                  .end(
                    JSON.stringify({
                      videos: manifest.videos.map((v) => ({
                        lesson: v.lesson,
                        durationSeconds: v.durationSeconds,
                        thumbnail: v.thumbnail
                          ? "/__course-local/thumbnail/" + v.lesson
                          : null,
                      })),
                      resources: manifest.resources.map((r, i) => ({
                        id: String(i),
                        name: basename(r.path),
                        lesson: r.lesson,
                      })),
                    }),
                  );
                return;
              }
              if (!/^\d+$/.test(index ?? "")) throw Error();
              if (kind === "resource") {
                const resource = manifest.resources[Number(index)];
                sendFile(
                  req,
                  res,
                  manifest.root,
                  resource.path,
                  resource.type,
                  true,
                );
                return;
              }
              const video = manifest.videos.find(
                (v) => v.lesson === Number(index),
              );
              if (!video) throw Error();
              if (kind === "thumbnail" && video.thumbnail) {
                sendFile(req, res, output, video.thumbnail, "jpg");
                return;
              }
              if (kind === "video" && video.type === "mp4") {
                sendFile(req, res, manifest.root, video.path, "mp4");
                return;
              }
              throw Error();
            } catch {
              res.writeHead(404).end();
            }
          });
        },
      },
    ],
  };
});
