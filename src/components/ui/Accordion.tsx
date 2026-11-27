import * as Accordion from "@radix-ui/react-accordion";
import { Plus } from "lucide-react";
export function FaqAccordion({
  items,
}: {
  items: { id: string; question: string; answer: string }[];
}) {
  return (
    <Accordion.Root type="single" collapsible dir="rtl" className="accordion">
      {items.map((item) => (
        <Accordion.Item value={item.id} key={item.id}>
          <Accordion.Header>
            <Accordion.Trigger>
              {item.question}
              <Plus size={20} />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Content>
            <p>{item.answer}</p>
          </Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
