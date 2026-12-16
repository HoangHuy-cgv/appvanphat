export type BlowingOutputView = {
  id: string;
  code: string;
  materialId: string;
  materialName: string;
  materialFullName?: string | null;
  quantity: number;
  note: string | null;
  createdBy: string;
  createdAt: string;
  month: string;
};
