/** A single-use reader. Both methods are synchronous. Discard the reader to cancel. */
export interface FieldStream {
  /** Accept decoded JSON text. May emit one fragment. Throws on an invalid stream. */
  write(chunk: string): void
  /** Require a complete document and exactly one unambiguous string at the path. */
  end(): void
}

/**
 * Select a string by literal key or path. Numbers denote array indices.
 * Append previews to a reversible view until the producer and reader both finish.
 * @throws TypeError for invalid arguments.
 * @throws RangeError for paths or documents deeper than 64 levels, or scalars over 128 characters.
 * @throws SyntaxError for malformed JSON, missing or ambiguous fields and unpaired output surrogates.
 */
export function createFieldStream(
  path: string | readonly (string | number)[],
  onText: (fragment: string) => void,
): FieldStream
