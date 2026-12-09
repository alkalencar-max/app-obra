import { redirect } from "next/navigation";

// Os dados da obra agora ficam na aba Cabeçalho.
export default async function DadosObra({ params }: PageProps<"/obras/[id]/dados">) {
  const { id } = await params;
  redirect(`/obras/${id}/cabecalho`);
}
