/**
 * Layer 2 (Application Business Rules): Base Single-Responsibility Use Case Input Port.
 * Each Use Case interface represents one atomic application action.
 */
export interface UseCase<TInput, TOutput> {
  execute(input: TInput): Promise<TOutput>;
}
