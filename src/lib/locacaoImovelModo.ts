// Regra do passo "Imóvel" do formulário de locação, por modo.
//
// Criação (novo): o imóvel pode ser um cadastro novo (gravado junto com a locação pela RPC
// criar_imovel_e_locacao) ou um imóvel já existente.
// Edição: só é possível trocar para um imóvel já existente. Cadastrar imóvel novo na edição
// foi removido (o caminho antigo gravava o imóvel antes do contrato e desfazia com excluirImovel).
//
// Função pura, sem I/O: usada pela UI (esconde a opção) e pela validação antes de gravar.

export type ModoFormularioLocacao = "novo" | "editar";

export function podeCadastrarImovelNovo(modo: ModoFormularioLocacao): boolean {
  return modo === "novo";
}

export const MSG_EDICAO_IMOVEL_NOVO_BLOQUEADO =
  "Na edição da locação só é possível trocar para um imóvel já cadastrado.";
