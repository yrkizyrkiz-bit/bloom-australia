import { dexaRichTextParts } from "@/lib/dexa/spec-richtext";

export function DexaRichText({
  text,
  className,
  keyClassName,
}: {
  text: string;
  className?: string;
  keyClassName?: string;
}) {
  return (
    <span className={className}>
      {dexaRichTextParts(text).map((part, index) =>
        part.bold ? (
          <strong key={index} className={keyClassName ?? "font-semibold text-foreground"}>
            {part.text}
          </strong>
        ) : (
          <span key={index}>{part.text}</span>
        )
      )}
    </span>
  );
}
