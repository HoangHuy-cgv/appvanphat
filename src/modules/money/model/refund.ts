export type RefundTarget = {
  kind: "order" | "receipt";
  id: string;
  code: string;
  credit: number;
  createdAt: string;
};
