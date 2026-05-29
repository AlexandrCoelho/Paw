export interface OrderListItem {
  id: string;
  nome: string;
  imagem: string;
  precoUnitario: number;
  quantidade: number;
  stockDisponivel?: number;
}