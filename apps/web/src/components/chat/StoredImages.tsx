import type { ChatAttachment, EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";
import { ExpandedImageDialog } from "./ExpandedImageDialog";
import type { ExpandedImagePreview } from "./ExpandedImagePreview";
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
  const [expanded, setExpanded] = useState<ExpandedImagePreview | null>(null);
  return (
    <div className="flex min-w-0 max-w-full flex-wrap gap-1 py-1">
      {resources.map((image, index) => {
        const url = urls[index];
        return url ? (
          <button
            type="button"
            key={image.attachmentId}
            aria-haspopup="dialog"
            className="relative max-w-full cursor-zoom-in overflow-hidden rounded-2xl after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/9 dark:after:ring-white/12"
            onClick={() => {
              const images = resources.flatMap((item, i) => {
                const src = urls[i];
                return src
                  ? [{ src, name: item.fileName, mimeType: item.mimeType, id: item.attachmentId }]
                  : [];
              });
              const selected = images.findIndex((item) => item.id === image.attachmentId);
              if (selected >= 0) setExpanded({ images, index: selected });
            }}
          >
            <img
              src={url}
              alt={image.fileName}
              className={
                resources.length === 1
                  ? "max-h-48 w-auto max-w-full object-contain"
                  : "size-28 object-cover object-top"
              }
            />
          </button>
        ) : (
          <span key={image.attachmentId} className="text-xs text-muted-foreground">
            {image.fileName}
          </span>
        );
      })}
      {expanded && <ExpandedImageDialog preview={expanded} onClose={() => setExpanded(null)} />}
    </div>
  );
}
