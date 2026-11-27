export function Model() {
  const point = (x: number, y: number, z: number) => [
    300 + x * 24 - y * 19,
    319 + x * 10 + y * 13 - z * 29,
  ];
  const coords = (vertices: number[][]) =>
    vertices.map((v) => point(v[0], v[1], v[2]).join(",")).join(" ");
  const line = (a: number[], b: number[]) => (
    <polyline points={coords([a, b])} fill="none" />
  );
  const levels = [0, 2.4, 4.8, 7.2];
  return (
    <svg
      viewBox="0 0 640 490"
      role="img"
      aria-label="שרטוט איזומטרי של מבנה מדורג עם שכבות מודל BIM"
      className="model"
      style={{ direction: "ltr" }}
    >
      <defs>
        <linearGradient id="glass" x2="1" y2="1">
          <stop stopColor="#8b5cf6" stopOpacity=".85" />
          <stop offset="1" stopColor="#4f46e5" stopOpacity=".12" />
        </linearGradient>
        <radialGradient id="ground">
          <stop stopColor="#81a1ff" stopOpacity=".28" />
          <stop offset="1" stopColor="#81a1ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="326" cy="352" rx="285" ry="90" fill="url(#ground)" />
      <g stroke="#8f96ca" strokeWidth=".7" opacity=".37">
        {Array.from({ length: 17 }, (_, i) => (
          <g key={i}>
            {line([i - 6, -5, 0], [i - 6, 10, 0])}
            {line([-6, i - 5, 0], [10, i - 5, 0])}
          </g>
        ))}
      </g>
      <g stroke="#a5b4fc" strokeWidth="1.2" strokeLinejoin="round">
        {levels.map((z, i) => {
          const x = 8 - i * 0.9,
            y = 6 - i * 0.7;
          return (
            <g key={z}>
              <polygon
                points={coords([
                  [0, 0, z],
                  [x, 0, z],
                  [x, y, z],
                  [0, y, z],
                ])}
                fill="url(#glass)"
              />
              {i > 0 && (
                <>
                  <polygon
                    points={coords([
                      [0, y, z],
                      [x, y, z],
                      [x, y, z - 2.4],
                      [0, y, z - 2.4],
                    ])}
                    fill="#37377a"
                    fillOpacity=".48"
                  />
                  <polygon
                    points={coords([
                      [x, 0, z],
                      [x, y, z],
                      [x, y, z - 2.4],
                      [x, 0, z - 2.4],
                    ])}
                    fill="#201f51"
                    fillOpacity=".65"
                  />
                  {Array.from({ length: 8 }, (_, j) => (
                    <g key={j} opacity=".72">
                      {line([(x * j) / 8, y, z], [(x * j) / 8, y, z - 2.4])}
                      {line([x, (y * j) / 8, z], [x, (y * j) / 8, z - 2.4])}
                    </g>
                  ))}
                </>
              )}
            </g>
          );
        })}
        <polygon
          points={coords([
            [1, 1, 8.2],
            [5.6, 1, 8.2],
            [5.6, 4.2, 8.2],
            [1, 4.2, 8.2],
          ])}
          fill="url(#glass)"
          stroke="#c4b5fd"
        />
      </g>
      <g fill="none" stroke="#5eead4" strokeWidth="1.2">
        <path
          d="M213 207H141l-29-30H57M404 125h46l27-30h96M433 309h80l24-24h46"
          strokeDasharray="4 5"
        />
        <circle cx="213" cy="207" r="4" />
        <circle cx="404" cy="125" r="4" />
        <circle cx="433" cy="309" r="4" />
      </g>
      <g fill="#c7d2fe" fontSize="12" fontFamily="monospace" letterSpacing="2">
        <text x="54" y="164">
          AI LAYER
        </text>
        <text x="485" y="82">
          BIM MODEL
        </text>
        <text x="502" y="271">
          REVIT / 3D
        </text>
      </g>
      <path
        d="M24 62V28h34m558 34V28h-34M24 429v34h34m558-34v34h-34"
        fill="none"
        stroke="#818cf8"
        opacity=".58"
      />
    </svg>
  );
}
