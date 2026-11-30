import type { LeopardStreamChunk } from "../../LeopardStreamChunk";

const isClosedControllerError = (error: unknown): error is TypeError =>
  error instanceof TypeError;

export const enqueueIfOpen = (
  controller: { enqueue(chunk: LeopardStreamChunk): void },
  chunk: LeopardStreamChunk,
  onDrop?: (error: TypeError) => void,
) => {
  try {
    controller.enqueue(chunk);
  } catch (error) {
    if (!isClosedControllerError(error)) throw error;
    onDrop?.(error);
  }
};

export const closeIfOpen = (controller: { close(): void }) => {
  try {
    controller.close();
  } catch (error) {
    if (!isClosedControllerError(error)) throw error;
  }
};
