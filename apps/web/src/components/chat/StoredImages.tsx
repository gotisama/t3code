import type { ChatAttachment, EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";
import { useAssetUrls } from "../../assets/assetUrls";

function imageResources(attachments: readonly ChatAttachment[]) {
  return attachments.flatMap((image) =>
    image.type === "image"
      ? [
          {
            _tag: "attachment" as const,
            attachmentId: image.id,
            fileName: image.name,
            mimeType: image.mimeType,
          },
        ]
      : [],
  );
}

export function StoredImages({
  environmentId,
  attachments,
}: {
  environmentId: EnvironmentId;
  attachments: readonly ChatAttachment[];
}) {
  const resources = imageResources(attachments);
  const urls = useAssetUrls(environmentId, resources);
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap gap-2 py-1">
      {resources.map((image, index) => {
        const url = urls[index];
        const active = expanded === image.attachmentId;
        return url ? (
          <button
            type="button"
            key={image.attachmentId}
            aria-expanded={active}
            className="max-w-full overflow-hidden rounded-lg border"
            onClick={() => setExpanded(active ? null : image.attachmentId)}
          >
            <img
              src={url}
              alt={image.fileName}
              className={
                active ? "max-h-[45dvh] max-w-full object-contain" : "size-16 object-cover"
              }
            />
          </button>
        ) : (
          <span key={image.attachmentId} className="text-xs text-muted-foreground">
            {image.fileName}
          </span>
        );
      })}
    </div>
  );
}
