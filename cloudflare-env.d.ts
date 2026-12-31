// Jen to, co z prostředí Workeru aplikace používá (celé @cloudflare/workers-types by přepsaly typy prohlížeče).

interface ImageHandle {
  transform(options: { width?: number; height?: number; fit?: "scale-down" }): ImageHandle;
  draw(
    overlay: ImageHandle,
    options?: { left?: number; top?: number; opacity?: number; repeat?: boolean | "x" | "y" },
  ): ImageHandle;
  output(options: { format: string; quality?: number; anim?: boolean }): Promise<{ response(): Response }>;
}

interface ImagesBinding {
  info(image: ReadableStream<Uint8Array>): Promise<{ format: string }>;
  input(image: ReadableStream<Uint8Array>): ImageHandle;
  text(content: string, options: { font?: { url: string }; size?: number; color?: string }): ImageHandle;
}

declare module "cloudflare:workers" {
  export const env: { IMAGES: ImagesBinding };
}
