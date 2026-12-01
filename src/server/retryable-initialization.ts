export function createRetryableInitializer(initializer: () => Promise<void>): () => Promise<void> {
  let initialization: Promise<void> | null = null;

  return () => {
    if (!initialization) {
      initialization = Promise.resolve()
        .then(initializer)
        .catch((error) => {
          // A rejected promise must not poison a warm serverless instance.
          // Clear it so the next request can retry after a transient DB issue is fixed.
          initialization = null;
          throw error;
        });
    }
    return initialization;
  };
}
