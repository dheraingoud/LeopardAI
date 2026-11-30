import type { LeopardStreamChunk } from "./LeopardStreamChunk";

export type LeopardStream = ReadableStream<LeopardStreamChunk>;

export type LeopardStreamEncoder = ReadableWritablePair<
  Uint8Array<ArrayBuffer>,
  LeopardStreamChunk
> & {
  headers?: Headers;
};

export const LeopardStream = {

  toResponse(stream: LeopardStream, transformer: LeopardStreamEncoder) {
    return new Response(LeopardStream.toByteStream(stream, transformer), {
      headers: transformer.headers ?? {},
    });
  },

  fromResponse(
    response: Response,
    transformer: ReadableWritablePair<
      LeopardStreamChunk,
      Uint8Array<ArrayBuffer>
    >,
  ) {
    return LeopardStream.fromByteStream(response.body!, transformer);
  },

  toByteStream(
    stream: LeopardStream,
    transformer: ReadableWritablePair<
      Uint8Array<ArrayBuffer>,
      LeopardStreamChunk
    >,
  ) {
    return stream.pipeThrough(transformer);
  },

  fromByteStream(
    readable: ReadableStream<Uint8Array<ArrayBuffer>>,
    transformer: ReadableWritablePair<
      LeopardStreamChunk,
      Uint8Array<ArrayBuffer>
    >,
  ) {
    return readable.pipeThrough(transformer);
  },
};
