/**
 * Reads "-z --name-only" output in which the format starts every commit with %x01.
 * Each record holds the rest of the format (when there is one) and then the file names.
 * What git prints before the first commit, such as the message of an annotated tag, is dropped.
 */
export const nameRecords = (output: string): readonly (readonly string[])[] =>
  output.split('\x01').slice(1).map(record =>
    record.split('\0').map(field => field.replace(/^\n/, '')).filter(Boolean));
