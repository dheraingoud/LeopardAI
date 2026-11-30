import { LeopardStream } from "../LeopardStream";
import { DataStreamEncoder } from "../serialization/data-stream/DataStream";
import {
  createLeopardStream,
  type LeopardStreamController,
} from "./leopard-stream";

export function createLeopardStreamResponse(
  callback: (controller: LeopardStreamController) => PromiseLike<void> | void,
) {
  return LeopardStream.toResponse(
    createLeopardStream(callback),
    new DataStreamEncoder(),
  );
}
