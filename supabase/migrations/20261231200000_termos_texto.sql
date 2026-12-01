-- =============================================================================
-- Termos: texto versionado no banco (homologação) + RPC termos_vigentes.
--
-- 1) coluna termos_versoes.texto (idempotente).
-- 2) v1 (provisória) recebe o texto cujo hash JÁ está gravado (hash não muda).
-- 3) v2 de 'proprietario' e 'imovel' com o texto da minuta; hash = sha256(UTF-8) do texto.
--    Versões existentes NÃO têm o hash alterado: a v2 é uma linha nova (versão + 1).
-- 4) termos_vigentes(p_tipo): versão mais nova já vigente do tipo (texto + hash). Público.
-- Versão de homologação: não vigente para produção até revisão jurídica.
-- =============================================================================

ALTER TABLE public.termos_versoes ADD COLUMN IF NOT EXISTS texto text;

UPDATE public.termos_versoes
   SET texto = $termos_v1_prop$TERMOS DO PROPRIETÁRIO - VERSÃO 1 (VERSÃO DE HOMOLOGAÇÃO)
Este texto é provisório, para testes, e não é a versão final. Depende de revisão jurídica.

1. Ao anunciar um imóvel no portal imob365, o proprietário, pessoa física, contrata a imob365 para administrar esse imóvel: anúncio, divulgação, atendimento, visitas e intermediação de locação ou venda.
2. A imob365 administra o imóvel. O cadastro e o anúncio são gratuitos. A remuneração da imob365 decorre apenas de locação ou venda concretizada, nas condições exibidas no aceite de cada imóvel.
3. O proprietário pode manter até 2 imóveis publicados ao mesmo tempo e pode despublicar seu imóvel a qualquer momento. Não há exclusividade.
4. O proprietário declara que é titular do imóvel ou tem poderes para negociá-lo e que as informações cadastradas são verdadeiras.
5. Ao aceitar estes termos, o proprietário passa a ser cliente da imob365 e acompanha seus imóveis pela área /conta.$termos_v1_prop$
 WHERE tipo = 'proprietario' AND versao = 1 AND texto IS NULL;

UPDATE public.termos_versoes
   SET texto = $termos_v1_imovel$ACEITE DO IMÓVEL - VERSÃO 1 (VERSÃO DE HOMOLOGAÇÃO)
Este texto é provisório, para testes, e não é a versão final. Depende de revisão jurídica.

Ao enviar este imóvel, autorizo a imob365 a administrá-lo nas condições comerciais exibidas no envio, que ficam congeladas para este imóvel enquanto ele estiver anunciado.$termos_v1_imovel$
 WHERE tipo = 'imovel' AND versao = 1 AND texto IS NULL;

INSERT INTO public.termos_versoes (tipo, versao, hash_texto, texto)
VALUES
  ('proprietario', 2, 'd73c75fea3a405b12234d8c6288f78153e036fe334ab3d59c290e09d20ad099f', $termos_v2_prop$VERSÃO DE HOMOLOGAÇÃO — não vigente para produção até revisão jurídica.

TERMOS DO PROPRIETÁRIO — VERSÃO 2


1. Objeto

1.1. Estes Termos regulam o uso do portal imob365 ("Plataforma") por pessoas físicas que sejam proprietárias de imóveis e desejem anunciá-los para venda ou locação.

1.2. Ao anunciar um imóvel na Plataforma, o Proprietário contrata a imob365 para a administração desse imóvel, nos termos da Cláusula 5, observadas as condições comerciais da Cláusula 6 aceitas no momento do aceite do imóvel.

1.3. O cadastro e o anúncio de imóveis na Plataforma são gratuitos para o Proprietário. A remuneração da imob365 decorre exclusivamente das condições da Cláusula 6, e só existe quando houver locação ou venda concretizada, conforme o caso.

2. Partes e definições

2.1. imob365: [RAZÃO SOCIAL DA PESSOA JURÍDICA], CNPJ [CNPJ], com sede em [ENDEREÇO], inscrita no CRECI sob o nº [CRECI DA PJ]. [A CONFIRMAR: habilitação da pessoa jurídica e responsável técnico, ver Parte 4, item 1.]

2.2. Proprietário: pessoa física maior de 18 anos e capaz, que comprove ser titular do imóvel anunciado ou ter poderes para negociá-lo. Ao aceitar a administração de um Imóvel, o Proprietário passa a ser Cliente da imob365, nos termos da Cláusula 3.4.

2.3. Imóvel: cada unidade cadastrada pelo Proprietário na Plataforma.

2.4. Interessado: pessoa que demonstre interesse em comprar ou alugar um Imóvel.

2.5. Aceite do Imóvel: ato pelo qual o Proprietário confirma, para um Imóvel específico, que a imob365 o administrará, com as condições comerciais vigentes naquele momento, conforme a Parte 2 deste documento.

2.6. Cliente: o Proprietário que aceita a administração de ao menos um Imóvel, passando a ser cliente da imob365 para esse fim.

2.7. Lead: Interessado captado pela imob365 em razão da divulgação de um Imóvel, por meio da Plataforma, de seus canais, de campanhas ou de seu atendimento.

2.8. Corretor Parceiro: corretor de imóveis, pessoa física ou jurídica, inscrito no CRECI, com quem a imob365 mantém parceria para atendimento e negociação de Imóveis, nos termos da Cláusula 5.6.

3. Papéis das partes

3.1. O Proprietário é o titular do imóvel e responsável por suas informações, documentos e pela autorização para negociá-lo.

3.2. A imob365 é responsável pela operação da Plataforma, pela administração dos Imóveis aceitos, pela análise dos anúncios, pelo atendimento e pela intermediação previstos nestes Termos, inclusive por meio de Corretores Parceiros.

3.3. A imob365 não é proprietária dos imóveis, não compra nem vende imóveis em nome próprio e não garante a concretização de qualquer negócio.

3.4. Ao aceitar a administração de um Imóvel, o Proprietário torna-se Cliente da imob365 e é atendido por ela nessa condição, inclusive pela área do Proprietário na Plataforma (/conta).

4. Cadastro e limite de anúncios

4.1. Para anunciar, o Proprietário deve criar conta, aceitar estes Termos e cadastrar as informações e documentos solicitados.

4.2. O Proprietário pode manter no máximo 2 (dois) Imóveis publicados simultaneamente na Plataforma. Imóveis em rascunho ou despublicados não contam para esse limite. [DECISÃO PENDENTE: se imóveis "em análise" contam ou não, ver Parte 5, item A.]

4.3. O Proprietário deve manter seus dados cadastrais atualizados. Informações falsas ou desatualizadas podem resultar em recusa, suspensão ou despublicação do anúncio.

5. Administração do imóvel

5.1. Ao aceitar o Imóvel, o Proprietário contrata a imob365 para administrá-lo, no que se refere a:

a) Anúncio: elaboração, revisão e publicação do anúncio do Imóvel na Plataforma e em outros canais de divulgação escolhidos pela imob365;

b) Divulgação: promoção do Imóvel, inclusive por meio de conteúdo, fotos, materiais e campanhas;

c) Atendimento: recebimento e triagem de Interessados, respostas a dúvidas e qualificação de propostas;

d) Visitas: agendamento e acompanhamento de visitas ao Imóvel, conforme disponibilidade informada pelo Proprietário;

e) Contratos: intermediação e formalização do contrato de locação ou de compra e venda, incluindo minuta, coleta de documentos e assinatura eletrônica. [A CONFIRMAR: quem assina como parte e quem é o contratante nos instrumentos, ver Parte 4, item 12.]

f) Cobrança e repasse: no caso de locação, recebimento dos valores devidos pelo locatário, repasse ao Proprietário e prestação de contas, nos termos da Cláusula 7.

5.2. A administração não inclui reformas, manutenção, despesas de condomínio, IPTU ou outros encargos do Imóvel, salvo disposição expressa em contrato específico. [DECISÃO PENDENTE: escopo da administração, ver Parte 5, item B.]

5.3. A imob365 poderá contratar terceiros para executar parte dos serviços acima, como fotografia, assessoria jurídica, serviços de assinatura eletrônica ou de meios de pagamento, sem que isso transfira sua responsabilidade pela administração perante o Proprietário. [A CONFIRMAR: validade dessa transferência de execução a terceiros, ver Parte 4, item 2.]

5.4. Leads. Enquanto o Imóvel estiver aceito e publicado, o Proprietário não negociará diretamente com os Leads do Imóvel sem comunicar a imob365. Os Leads originados pela imob365 pertencem à operação da imob365. Interessados que já procuravam o Proprietário antes do aceite podem ser atendidos diretamente por ele, desde que informados por escrito à imob365 antes da publicação do Imóvel.

5.5. Fluxo de venda e registro do contrato. Na venda, a negociação segue as etapas abaixo, acompanhadas pelo Proprietário na área do Proprietário (/conta):

a) negociação com o Interessado, conduzida pela imob365 ou por Corretor Parceiro;

b) confirmação, por escrito, de que a negociação foi concluída, com as condições acordadas;

c) registro do contrato no módulo jurídico da Plataforma, a partir da confirmação da negociação concluída;

d) formalização do negócio, incluindo assinatura eletrônica e escritura, conforme o caso.

5.5.1. O Proprietário é comunicado de cada etapa e não precisa acessar o módulo jurídico da Plataforma para acompanhar o negócio. [A CONFIRMAR: validade do registro no módulo jurídico e natureza dos instrumentos preliminares, ver Parte 4, itens 2 e 4.]

5.6. Intermediação e direcionamento a Corretores Parceiros.

5.6.1. A imob365 intermedeia a venda e a locação dos Imóveis aceitos, por sua própria equipe ou por Corretores Parceiros.

5.6.2. A imob365 poderá direcionar o atendimento e a negociação de um Imóvel a Corretores Parceiros e informará ao Proprietário, pelos canais da Plataforma, quem está conduzindo cada negociação.

5.6.3. Cada Corretor Parceiro atua sob sua própria inscrição no CRECI e responde pela sua atuação profissional, nos limites da lei.

5.6.4. O direcionamento a Corretor Parceiro não cria nova obrigação de pagamento ao Proprietário além das condições da Cláusula 6. [A CONFIRMAR: forma de intermediação pela imob365, habilitação da pessoa jurídica no CRECI e eventual divisão de remuneração com Corretor Parceiro, ver Parte 4, itens 1 e 3.]

6. Condições comerciais

6.1. Locação. Pela administração de Imóvel locado, a imob365 terá direito a:

a) [PCT_PRIMEIRO_ALUGUEL] do valor do primeiro aluguel, sem encargos, pago pelo locatário no início da locação;

b) 10% (dez por cento) do valor de cada aluguel mensal recebido durante a vigência da locação. A base de cálculo é o valor do aluguel, sem encargos. Condomínio, IPTU e demais encargos não integram a base.

6.2. Venda. Na venda concretizada de Imóvel, a imob365 terá direito a [PCT_VENDA] do valor final da venda, pago pelo Proprietário, que é o vendedor. A comissão é devida após a venda concretizada, assim entendida a conclusão da negociação confirmada e o registro do contrato no módulo jurídico da Plataforma, conforme a Cláusula 5.5. [DECISÃO PENDENTE: prazo e forma de pagamento, ver Parte 5, item C.] [A CONFIRMAR: validade da cobrança ao vendedor, inclusive em promessa, escritura e eventual distrato, ver Parte 4, item 4.]

6.3. Congelamento das condições. As condições comerciais deste item são as vigentes no momento do Aceite do Imóvel, exibidas no próprio aceite, e ficam congeladas para aquele Imóvel durante todo o período em que ele estiver aceito.

6.4. Alteração das condições. A imob365 poderá alterar as condições comerciais para novos aceites, mediante aviso prévio de [PRAZO_AVISO_ALTERACAO] dias na Plataforma. Alterações não se aplicam retroativamente a Imóveis já aceitos. [A CONFIRMAR: regra de alteração e eventual direito de saída sem ônus do Proprietário nesse caso, ver Parte 4, item 9.]

6.5. Tributos e documentos fiscais. Os valores de que trata esta Cláusula são pagos pelo Proprietário, que será responsável por eventuais tributos incidentes sobre a sua receita de locação ou venda, observada a Cláusula 7.4. A imob365 emitirá documento fiscal sobre os seus honorários conforme a legislação aplicável. [A CONFIRMAR: parecer tributário e fiscal de contador, ver Parte 4, itens 5 e 6.]

6.6. Nenhum valor é cobrado do Proprietário apenas por cadastrar ou manter anúncio na Plataforma, sem locação ou venda concretizada.

6.7. Retenções e ISS. As retenções de imposto de renda na fonte e o ISS incidentes sobre as operações previstas nesta Cláusula não têm alíquota fixada neste instrumento. Seu tratamento será negociado ao final de cada transação e formalizado em cláusula própria no respectivo contrato.

7. Repasse e prestação de contas

7.1. Na locação, a imob365 receberá os valores pagos pelo locatário, deduzirá as taxas devidas nos termos da Cláusula 6 e repassará o saldo ao Proprietário, por meio do sistema de locação da Plataforma, para a conta Pix cadastrada pelo Proprietário.

7.2. Flexibilidade do repasse. O repasse é flexível: seus prazos e condições dependem do tipo de transação e podem ser de livre acordo entre as partes, sempre firmados em contrato pelo módulo jurídico ou pelo fluxo da Plataforma. Na ausência de condição diversa pactuada, o repasse será feito até o dia [DIA_REPASSE] do mês seguinte ao recebimento do aluguel. [DECISÃO PENDENTE: tratamento de atraso do locatário, ver Parte 5, item D.]

7.3. A imob365 disponibilizará ao Proprietário, no sistema, extrato com os valores recebidos, as taxas descontadas e o valor repassado. [DECISÃO PENDENTE: periodicidade e formato da prestação de contas, ver Parte 5, item D.]

7.4. Retenções tributárias na fonte, inclusive de imposto de renda sobre valores repassados ao Proprietário pessoa física, serão tratadas conforme a Cláusula 6.7 e informadas no extrato. [A CONFIRMAR: regime de retenção validado por contador, ver Parte 4, item 5.]

7.5. O Proprietário deve manter sua conta Pix em seu próprio nome. A imob365 não se responsabiliza por repasses feitos para dados informados incorretamente pelo Proprietário, mas deverá, quando notificada, ajudar a corrigir o problema. [A CONFIRMAR: validade dessa limitação, ver Parte 4, item 8.]

7.6. Pendências de pagamento do locatário, inadimplência, multas e ações de cobrança seguirão o contrato de locação e as regras de cobrança aplicáveis. [DECISÃO PENDENTE: se a imob365 garante o repasse mesmo sem pagamento do locatário, ver Parte 5, item E.] [A CONFIRMAR: validade jurídica de eventual garantia de repasse, ver Parte 4, item 8.]

8. Moderação de anúncios

8.1. Antes de ir ao ar, cada anúncio passa por análise automatizada que considera, entre outros fatores: completude do cadastro, qualidade das fotos e informações, verificações antifraude, análise de conteúdo com apoio de inteligência artificial e denúncias recebidas.

8.2. A imob365 pode aprovar, recusar, solicitar correções, pausar ou despublicar anúncios que não atendam a estes Termos, à legislação ou às regras da Plataforma, sempre com comunicação ao Proprietário, salvo em casos de risco imediato de fraude ou ilegalidade.

8.3. A análise automatizada pode cometer erros. O Proprietário pode solicitar revisão humana de qualquer decisão pelos canais de atendimento da Plataforma, no prazo de resposta informado nesses canais. [DECISÃO PENDENTE: prazo de resposta para revisão, ver Parte 5, item F.]

8.4. A aprovação de um anúncio pela imob365 não significa confirmação de que as informações do Imóvel são verdadeiras. A responsabilidade pelas informações permanece com o Proprietário (Cláusula 9).

9. Responsabilidades do Proprietário

9.1. O Proprietário declara e garante que:

a) é titular do Imóvel ou tem poderes para negociá-lo;
b) as informações, fotos, medidas, preços e descrições são verdadeiras, completas e atualizadas;
c) possui e fornecerá os documentos do Imóvel exigidos para a locação ou venda, como matrícula, certidões, comprovantes de quitação de tributos e condomínio, e documentos pessoais;
d) o Imóvel não tem ônus, pendências ou restrições que impeçam sua negociação, salvo as que tiver informado expressamente;
e) não está publicando o mesmo Imóvel em outra plataforma que lhe imponha exclusividade, quando isso for incompatível com a administração contratada. [A CONFIRMAR: compatibilidade com cláusulas de exclusividade de outras plataformas, ver Parte 4, item 2.]

9.2. A imob365 não verifica de forma independente todas as informações do Imóvel nem substitui a análise jurídica da matrícula. Recomenda-se que o Interessado e o Proprietário façam as conferências necessárias antes da assinatura de qualquer contrato.

9.3. O Proprietário responderá por prejuízos causados à imob365 ou a terceiros em decorrência de informações falsas, documentos inválidos ou anúncio de Imóvel de terceiro sem autorização. [A CONFIRMAR: responsabilidade por anúncio falso ou imóvel de terceiros, ver Parte 4, item 7.]

10. Denúncias e despublicação

10.1. Qualquer pessoa pode denunciar um anúncio na Plataforma. Denúncias são analisadas pela imob365, que poderá pausar o anúncio enquanto apura o caso.

10.2. O Proprietário será notificado da denúncia e poderá apresentar esclarecimentos e documentos no prazo de [PRAZO_DEFESA] dias.

10.3. Se confirmada a infração, a imob365 poderá despublicar o anúncio e, em casos graves ou reincidentes, suspender ou encerrar a conta do Proprietário.

11. Ausência de exclusividade e saída

11.1. Esta contratação não é exclusiva. O Proprietário pode, a qualquer momento, despublicar seus anúncios, deixar de usar a Plataforma e encerrar a administração de qualquer Imóvel.

11.2. Não há prazo mínimo de permanência. Para sair, basta o Proprietário despublicar o Imóvel ou encerrar a sua conta, pelos meios disponibilizados na Plataforma.

11.3. A despublicação encerra a divulgação do Imóvel na Plataforma a partir da data em que for efetivada. Os Leads originados pela imob365 permanecem na operação da imob365 e não são transferidos ao Proprietário com a saída. Negociações já iniciadas, contratos já assinados e valores já devidos continuam regidos pelas condições aplicáveis àquele negócio, incluindo a Cláusula 6. [DECISÃO PENDENTE: se há comissão sobre negócio fechado após a saída com Lead da imob365, ver Parte 5, item G.]

11.4. Não será cobrada multa pela saída, nem pelo simples encerramento da conta.

12. Privacidade e dados pessoais

12.1. A imob365 trata dados pessoais do Proprietário, incluindo nome, CPF, e-mail, telefone, dados bancários para repasse (chave Pix) e documentos do Imóvel, conforme a Lei nº 13.709/2018 (LGPD) e a Política de Privacidade da Plataforma.

12.2. As bases legais são: (a) execução do contrato e dos procedimentos preliminares a ele (art. 7º, V); (b) cumprimento de obrigação legal ou regulatória, como emissão de documentos fiscais e retenções tributárias (art. 7º, II); (c) legítimo interesse, para prevenção à fraude e segurança da Plataforma (art. 7º, IX), observadas as salvaguardas legais; e (d) consentimento, quando necessário para finalidades específicas, como comunicações de marketing (art. 7º, I). [A CONFIRMAR: parecer sobre as bases legais, especialmente a de legítimo interesse para análise antifraude e por IA, ver Parte 4, item 11.]

12.3. O CPF do Proprietário é coletado para identificação, verificação antifraude, emissão de documentos fiscais, retenções tributárias e repasses. Não será usado para outra finalidade sem base legal adequada.

12.4. Dados do Imóvel e fotos publicados poderão ser exibidos publicamente, sem dados pessoais do Proprietário, que não serão divulgados a Interessados sem a sua anuência, salvo quando necessários à formalização de um negócio.

12.5. O Proprietário pode exercer seus direitos como titular de dados (confirmação, acesso, correção, anonimização, portabilidade, eliminação e informação sobre compartilhamento), pelos canais indicados na Política de Privacidade.

12.6. Documentos e informações enviados para análise de anúncio poderão ser processados por sistemas automatizados, incluindo ferramentas de inteligência artificial, sempre com as salvaguardas previstas na Política de Privacidade. [A CONFIRMAR: informar ao titular o uso de IA em análise e o direito de revisão humana, ver Parte 4, item 11.]

13. Foro e disposições gerais

13.1. Estes Termos são regidos pelas leis brasileiras.

13.2. Fica eleito o foro da comarca de [COMARCA] para dirimir controvérsias, ressalvado o direito do consumidor de propor ação em seu domicílio, quando aplicável. [A CONFIRMAR: aplicação do Código de Defesa do Consumidor à relação com o Proprietário e foro, ver Parte 4, item 10.]

13.3. A imob365 poderá alterar estes Termos, mediante aviso prévio de [PRAZO_AVISO_TERMOS] dias. Alterações não se aplicam a Imóveis já aceitos, salvo quando forem exigidas por lei. [A CONFIRMAR: ver Parte 4, item 9.]

13.4. Se qualquer cláusula for considerada inválida, as demais permanecem em vigor.

13.5. A tolerância de uma parte quanto ao descumprimento de qualquer obrigação não implica renúncia ao direito de exigi-la.

13.6. O aceite eletrônico destes Termos, com registro de data, hora e versão, tem validade como manifestação de vontade do Proprietário.

Versão: 2 | Data de vigência: [DATA]
$termos_v2_prop$),
  ('imovel', 2, '6db1008378d9fdc396c3ba144af5a0d9747686069ef81021d303f27115c82847', $termos_v2_imovel$VERSÃO DE HOMOLOGAÇÃO — não vigente para produção até revisão jurídica.

ACEITE DO IMÓVEL — VERSÃO 2

Título: Confirme a administração deste imóvel

Ao publicar este imóvel, você contrata a imob365 para administrá-lo: anúncio, divulgação, atendimento de interessados, visitas, intermediação da negociação (inclusive por meio de corretores parceiros), formalização do contrato pelo fluxo da Plataforma e, no caso de locação, cobrança e repasse dos valores. Como cliente da imob365, você acompanha cada etapa na área do Proprietário (/conta). A administração não é exclusiva e você pode despublicar o imóvel a qualquer momento, sem multa e sem prazo mínimo. Os Leads originados pela imob365 permanecem com a imob365.

Este imóvel é administrado pela imob365. As condições abaixo ficam congeladas para este imóvel a partir do aceite.

Quadro de condições comerciais (congeladas no aceite)

Finalidade — Condição — Valor aplicado neste aceite
Locação — [PCT_PRIMEIRO_ALUGUEL] do primeiro aluguel, sem encargos — [PCT_PRIMEIRO_ALUGUEL_VALOR]%
Locação — 10% de cada aluguel mensal recebido, sem encargos — 10%
Venda — [PCT_VENDA] do valor final da venda concretizada, pago pelo Proprietário após a venda — [PCT_VENDA_VALOR]%

Aplicam-se apenas as linhas correspondentes à finalidade anunciada: [FINALIDADE_DO_IMOVEL].
Repasse (locação): conforme acordado para a transação e formalizado em contrato. Na ausência de condição diversa, até o dia [DIA_REPASSE] do mês seguinte, via Pix cadastrado, já descontadas as taxas.
IR retido e ISS: serão tratados em cláusula própria, negociada ao final de cada transação.
Data e hora do aceite: [DATA_HORA] | Versão dos Termos: [VERSAO_TERMOS].

Li e aceito a administração deste imóvel pela imob365, inclusive a intermediação por meio de corretores parceiros, e as condições comerciais acima, conforme os Termos do Proprietário, versão [VERSAO_TERMOS]. Entendo que a administração não é exclusiva e que posso despublicar o imóvel a qualquer momento.

Nota: o aceite é registrado no banco com o imóvel, a versão dos Termos, o texto exibido, as condições congeladas, a data e hora, o endereço IP e o identificador da conta. [A CONFIRMAR: retenção desses registros e base legal, ver Parte 4, item 11.]
$termos_v2_imovel$)
ON CONFLICT (tipo, versao) DO NOTHING;

-- Integridade: o hash gravado tem de ser o sha256 do texto gravado.
DO $$
DECLARE
  v_ruim int;
BEGIN
  SELECT count(*) INTO v_ruim
    FROM public.termos_versoes
   WHERE texto IS NOT NULL
     AND encode(sha256(convert_to(texto, 'UTF8')), 'hex') <> hash_texto;
  IF v_ruim > 0 THEN
    RAISE EXCEPTION 'termos_versoes: hash_texto nao confere com texto (% linha(s))', v_ruim;
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- termos_vigentes(p_tipo): versão mais nova já vigente do tipo.
-- Público (anon e authenticated): texto dos termos não é dado pessoal.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.termos_vigentes(p_tipo text)
RETURNS TABLE (
  tipo text,
  versao int,
  texto text,
  hash_texto text,
  vigente_desde timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF p_tipo IS NULL OR p_tipo NOT IN ('proprietario', 'imovel') THEN
    RAISE EXCEPTION 'Tipo de termo inválido.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  RETURN QUERY
    SELECT t.tipo, t.versao, t.texto, t.hash_texto, t.vigente_desde
      FROM public.termos_versoes t
     WHERE t.tipo = p_tipo
       AND t.vigente_desde <= now()
     ORDER BY t.versao DESC
     LIMIT 1;
END
$function$;

REVOKE ALL ON FUNCTION public.termos_vigentes(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.termos_vigentes(text) TO anon, authenticated, service_role;
