export const CONCEPTS = [
  { id: "load-balancing", title: "How a load balancer chooses", question: "Which server should get the next request?" },
  { id: "consistent-hashing", title: "Consistent hashing", question: "Where does each key live, and what moves when a server joins?" },
  { id: "cache-eviction", title: "Cache eviction", question: "Memory is full. What do you throw away?" },
  { id: "kafka-partitions", title: "Kafka partitions and consumer groups", question: "Who reads what, and in which order?" },
  { id: "event-sourcing", title: "Event sourcing", question: "What if you never overwrite anything?" },
] as const;
export type ConceptId = (typeof CONCEPTS)[number]["id"];
export const findConcept = (id: string) => CONCEPTS.find((concept) => concept.id === id);
