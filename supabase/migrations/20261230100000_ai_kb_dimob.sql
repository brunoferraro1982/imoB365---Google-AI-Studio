-- Base de conhecimento do assistente: DIMOB (Declaração de Informações sobre
-- Atividades Imobiliárias), gerador do /app/locacao/dimob.
-- Fatos conferidos com a tela e as regras reais do gerador (src/lib/dimob*.ts,
-- src/routes/app.locacao.dimob.tsx). Categoria 'backend-locacao' (mesma da
-- entrada "Como cadastrar uma locação"). Idempotente: upsert pelo título
-- (índice único criado em 20261103180000).

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$O que é a DIMOB e quem precisa declarar$kb$, $kb$A DIMOB (Declaração de Informações sobre Atividades Imobiliárias) é uma obrigação acessória da Receita Federal, prevista na Instrução Normativa RFB 1.115/2010. Ela informa à Receita as operações de intermediação de locação e de venda de imóveis feitas pela imobiliária no ano. Quem declara é a imobiliária (pessoa jurídica) que intermediou essas operações. O programa oficial para gerar o arquivo é o PGD DIMOB 2.9, da própria Receita. No imob365, o gerador da DIMOB fica em Locação › DIMOB (/app/locacao/dimob).$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$o que é a dimob$kb$,$kb$como declaro a dimob$kb$,$kb$quem declara a dimob$kb$,$kb$dimob imobiliária$kb$,$kb$declaração de atividades imobiliárias$kb$,$kb$instrução normativa 1115$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Prazo de entrega da DIMOB e o ano-calendário$kb$, $kb$A DIMOB é entregue uma vez por ano, referente ao ano-calendário anterior (de 1º de janeiro a 31 de dezembro). O prazo de entrega é o último dia útil de fevereiro do ano seguinte ao ano-calendário. Por exemplo, a DIMOB do ano-calendário de um ano deve ser entregue até o último dia útil de fevereiro do ano seguinte. No gerador, o ano escolhido na tela é o ano-calendário das operações que entram no arquivo.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$prazo da dimob$kb$,$kb$até quando entrego a dimob$kb$,$kb$data limite da dimob$kb$,$kb$dimob fevereiro$kb$,$kb$ano-calendário da dimob$kb$,$kb$qual ano devo declarar na dimob$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Como cadastrar o declarante da DIMOB$kb$, $kb$Os dados do declarante ficam em Locação › DIMOB (/app/locacao/dimob), no bloco do declarante. Preencha o CNPJ, a razão social, o CPF do responsável (com os dígitos verificadores corretos) e o endereço, incluindo o CEP. Ao informar o CEP, o endereço é preenchido automaticamente. O código TOM do município do declarante não é digitado: ele vem da tabela oficial de municípios da DIMOB, carregada pelo administrador do sistema em Municípios DIMOB (código TOM). Se o município não estiver nessa tabela, o gerador avisa antes de liberar o arquivo.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$como cadastro o declarante da dimob$kb$,$kb$dados do declarante$kb$,$kb$cnpj na dimob$kb$,$kb$cpf do responsável dimob$kb$,$kb$onde informo o cep da imobiliária na dimob$kb$,$kb$código tom$kb$,$kb$o que é o código tom$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Rendimento do locador na DIMOB: valor bruto ou só a comissão$kb$, $kb$Na DIMOB, cada locação informa o rendimento do locador (o proprietário). Há duas opções, escolhidas nas opções da declaração em Locação › DIMOB. A opção padrão é o valor bruto, que é o aluguel total recebido pelo locador. A outra opção é informar somente a comissão, que é o valor que a imobiliária recebeu pela intermediação. Escolha a forma que corresponde ao que foi efetivamente declarado para a operação.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$valor bruto ou comissão na dimob$kb$,$kb$o que é rendimento do locador$kb$,$kb$dimob aluguel bruto$kb$,$kb$dimob só comissão$kb$,$kb$como informo o aluguel na dimob$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Sítio, chácara e fazenda na DIMOB: rural ou urbano$kb$, $kb$Na DIMOB, sítio, chácara e fazenda são tratados como imóvel rural por padrão. Nas opções da declaração, é possível escolher que sejam declarados como urbano. A escolha vale só para o R04 (intermediação de venda). Os registros R02 (locação) continuam como urbano (U), como antes. Os demais imóveis entram como urbano (U).$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$sítio na dimob$kb$,$kb$chácara na dimob$kb$,$kb$fazenda na dimob$kb$,$kb$imóvel rural na dimob$kb$,$kb$rural ou urbano na dimob$kb$,$kb$r04 rural$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Declaração retificadora da DIMOB e o recibo de 12 dígitos$kb$, $kb$Quando a DIMOB precisa corrigir uma declaração já entregue, ela é uma declaração retificadora. Para isso, informe o recibo da declaração original no campo Declaração retificadora (opcional). O recibo tem 12 dígitos. Se o número informado não tiver 12 dígitos, o gerador não aceita o recibo. O recibo a ser informado é o da declaração original, transmitida anteriormente pela Receitanet.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$dimob retificadora$kb$,$kb$como retifico a dimob$kb$,$kb$recibo da dimob$kb$,$kb$corrigir dimob já entregue$kb$,$kb$número do recibo da dimob$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Locatário não domiciliado no Brasil (NDP) na DIMOB$kb$, $kb$O gerador da DIMOB aceita locatário não domiciliado no país (NDP). Esse caso é aceito pelo gerador, com um aviso do programa. Confira esse aviso e os dados do locatário antes de baixar o TXT.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$locatário estrangeiro na dimob$kb$,$kb$não domiciliado dimob$kb$,$kb$ndp dimob$kb$,$kb$inquilino no exterior dimob$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Intermediação de venda na DIMOB (R04)$kb$, $kb$A intermediação de venda vai para a DIMOB no registro R04. Entram os contratos de venda com status ativo ou encerrado (concluído) e com data de início no ano-calendário da declaração. Contratos em rascunho, cancelados ou rescindidos ficam fora do arquivo, e o sistema os lista na prévia com o motivo. Contratos de outro ano são ignorados. O valor de cada contrato é a soma das comissões não canceladas, a pagar ou pagas.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$intermediação de venda na dimob$kb$,$kb$r04 dimob$kb$,$kb$contrato de venda na dimob$kb$,$kb$venda entra na dimob$kb$,$kb$contrato rescindido na dimob$kb$,$kb$quais vendas aparecem na dimob$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Passo a passo para gerar e importar a DIMOB$kb$, $kb$Em Locação › DIMOB (/app/locacao/dimob): 1) preencha o declarante e confira os municípios e os códigos TOM. 2) Confira CEP e município (botão Conferir CEP e município). 3) Gere a prévia para revisar os registros e as pendências. 4) Baixe o arquivo TXT. 5) Importe o TXT no PGD DIMOB 2.9 da Receita. 6) No programa, marque a caixa de veracidade das informações. Essa marcação não vem no arquivo, então precisa ser feita no programa. 7) Clique em Verificar Pendências e confira que nenhum erro aparece. 8) Grave o arquivo e transmita pelo Receitanet. A transmissão é feita por você, com certificado digital, fora do imob365.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$como gero a dimob$kb$,$kb$passo a passo da dimob$kb$,$kb$como baixar o txt da dimob$kb$,$kb$como importar a dimob no pgd$kb$,$kb$verificar pendências dimob$kb$,$kb$como transmitir a dimob$kb$,$kb$receitanet dimob$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$Erros comuns na DIMOB e como resolver$kb$, $kb$Os erros mais frequentes ao gerar a DIMOB são: (1) código de município inválido: o código TOM do imóvel ou do declarante não está na tabela oficial, ou é de outro município. Confira a cidade e a UF cadastradas. (2) CEP fora da faixa do município, ou CEP genérico (que termina em 000): informe o CEP do logradouro. (3) Caractere sem equivalente em ASCII: o arquivo não aceita caracteres sem equivalente em ASCII (por exemplo, emoji ou alguns símbolos). Ajuste o texto desses campos e gere o arquivo de novo. (4) Declaração retificadora sem recibo: informe o recibo de 12 dígitos da declaração original. (5) Pendência por veracidade não marcada: marque a caixa de veracidade no PGD DIMOB 2.9 e clique em Verificar Pendências de novo.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$erro na dimob$kb$,$kb$código de município inválido dimob$kb$,$kb$cep genérico dimob$kb$,$kb$dimob não aceita caractere$kb$,$kb$pendência dimob$kb$,$kb$dimob deu erro o que fazer$kb$,$kb$cep fora da faixa dimob$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();

INSERT INTO public.ai_knowledge_base (titulo, conteudo, categoria, perguntas, ativo)
VALUES ($kb$O sistema transmite a DIMOB à Receita Federal?$kb$, $kb$Não. O imob365 gera o arquivo TXT da DIMOB, com a prévia e as conferências, mas não transmite a declaração à Receita Federal. A transmissão é feita pelo responsável, pelo Receitanet, com certificado digital, fora do sistema. Depois de transmitir, guarde o recibo de entrega.$kb$, $kb$backend-locacao$kb$, ARRAY[$kb$o imob365 envia a dimob?$kb$,$kb$transmite a dimob pelo sistema?$kb$,$kb$dimob enviada pelo imob365$kb$,$kb$precisa de certificado digital para a dimob$kb$]::text[], true)
ON CONFLICT (titulo) DO UPDATE SET conteudo = EXCLUDED.conteudo, categoria = EXCLUDED.categoria,
  perguntas = EXCLUDED.perguntas, ativo = true, updated_at = now();
