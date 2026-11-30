# Avaliação de legítimo interesse — Control Finance

Registro exigido pela LGPD (art. 10, §§ 2º e 3º, e art. 37) para os tratamentos que a Política de Privacidade
(seção 3) apoia no legítimo interesse (art. 7º, IX). O método segue as três fases do
[Guia Orientativo da ANPD sobre Legítimo Interesse](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia_orientativo_hipoteses_legais_tratamento_de_dados_pessoais_legitimo_interesse)
(v1.0, fevereiro de 2024): finalidade, necessidade, balanceamento e salvaguardas. O modelo do Anexo II do guia é
facultativo.

- **Data:** 18/11/2026 (versão 1).
- **Preenchido por:** equipe de desenvolvimento. Não houve revisão jurídica externa.
- **Situação:** avaliação preliminar. Ela documenta o raciocínio e as salvaguardas que existem no código, mas não
  valida juridicamente os tratamentos. Revisar quando o controlador estiver constituído, quando um tratamento mudar e,
  no mínimo, uma vez por ano.

Fora deste registro: dados de funcionários e fornecedores cadastrados por empresas, em que o Control Finance é
operador e a base legal é definida pela empresa controladora (Termos de Uso, seção 5).

---

## 1. Proteção da conta contra tentativas abusivas

| Campo | Conteúdo |
|---|---|
| Operação | Limitar tentativas de login, cadastro e exclusão de conta (`RateLimitService`) |
| Dados | HMAC (chave do servidor) do IP e do identificador digitado (e-mail ou CPF/CNPJ), com a contagem de tentativas da janela de 15 min (`RateLimitService`, tabela `PolpApiCooldowns`) |
| Titulares | Usuários e qualquer pessoa que tente acessar uma conta |
| Finalidade | Impedir tentativas automatizadas contra uma conta ou distribuídas entre contas |
| Hipótese | Legítimo interesse do controlador (art. 7º, IX; art. 10, II: proteção do titular) |

**Fase 1, finalidade.** É um interesse concreto e atual: endpoints de autenticação expostos na internet recebem
tentativas automatizadas. O interesse é lícito e também protege o próprio titular.

**Fase 2, necessidade.** Sem o IP não há como limitar ataques distribuídos, e sem o identificador não há como
proteger uma conta específica. Gravar a contagem é necessário para o limite valer entre instâncias e reinícios (em memória,
cada servidor dava ao atacante uma nova cota). Minimização: nem o IP nem o identificador são gravados, só o código (pseudonimizado,
não anônimo); o registro deixa de valer ao fim da janela e é apagado em minutos com tráfego de login ou na limpeza diária. Nenhuma
alternativa menos intrusiva atende a mesma finalidade.

**Fase 3, balanceamento e salvaguardas.** Quem acessa um serviço on-line espera esse tipo de controle. O impacto é
baixo: um bloqueio temporário, sem decisão sobre a pessoa e sem perfil. As salvaguardas são retenção curta, só
códigos com chave do servidor no banco (nunca o IP ou o identificador) e transparência na Política (seções 2 e 3).

**Conclusão preliminar:** o balanceamento é favorável. Não há risco que indique a necessidade de RIPD.

---

## 1.1 Distribuição justa das verificações de autorização bancária

| Campo | Conteúdo |
|---|---|
| Operação | Repartir por usuário e por origem a capacidade das operações da integração bancária disparadas pelo usuário (verificação, retomada, criação de consentimento, saldo: `PolpInboxStore.PostgresFairClaimSql`, `PolpInteractiveSlots`) |
| Dados | HMAC do IP com chave do servidor (IPv6 agrupado por /64), nunca o IP, na linha da operação (`PolpWebhookEvents.SourceKey`), e um hash do id do usuário (`OwnerKey`); os dois são apagados quando a operação termina ou expira |
| Titulares | Usuários que estão conectando um banco |
| Finalidade | Impedir que uma conta, ou muitas contas na mesma origem, monopolizem a capacidade compartilhada da Polp |
| Hipótese | Legítimo interesse do controlador (art. 7º, IX; art. 10, II: proteção dos titulares e do serviço) |

**Fase 1, finalidade.** A capacidade da Polp é única para todos os usuários; sem distribuição por origem, quem cria
várias contas num mesmo ponto ocupa a vez de usuários legítimos. Decisão do dono em 2026-11-24.

**Fase 2, necessidade.** O limite por usuário não cobre várias contas de uma mesma origem, e o sinal precisa valer entre
instâncias, por isso é gravado. Minimização: só o código (irreversível sem a chave), só na linha da operação, apagado
quando ela termina, expira ou é descartada; uma verificação espera no máximo 2 minutos. A remoção depende de algum
processo do serviço estar no ar (worker, API ou limpeza diária): com tudo fora do ar, ela acontece na volta. Não há cota
por IP: sob disputa, cada origem recebe uma vez por rodada; sem disputa, nada muda.

**Fase 3, balanceamento e salvaguardas.** Impacto baixo: nenhum bloqueio, só ordem de atendimento; redes compartilhadas
(NAT corporativo, universitário ou móvel) dividem uma vez quando a fila está disputada, o que pode atrasar a verificação,
mas nunca a recusa. Transparência na Política (seções 2 e 3, versão 2026-11-24).

**Conclusão preliminar:** o balanceamento é favorável. Não há risco que indique a necessidade de RIPD.

---

## 1.2 Limite da consulta de CEP

**Desativado em 30/11/2026:** a consulta de CEP não tem rota ativa, então este tratamento não ocorre. A avaliação fica registrada para quando a consulta voltar.

| Campo | Conteúdo |
|---|---|
| Operação | Limitar a 30 por 10 min a consulta de CEP do cadastro e de Privacidade e dados (`PostalCodeRateLimit`, aprovado pelo proprietário em 27/11/2026) |
| Dados | HMAC (chave de busca do servidor) do id do usuário logado ou, sem sessão, da origem de rede (`NetworkSource`: IPv4 por endereço, IPv6 por /64), com a contagem da janela de 10 min (tabela `PolpApiCooldowns`) |
| Titulares | Quem preenche um endereço no cadastro ou nas configurações |
| Finalidade | Impedir que a rota anônima de consulta seja usada para repassar volume abusivo ao ViaCEP e sobrecarregar o serviço |
| Hipótese | Legítimo interesse do controlador (art. 7º, IX; art. 10, II: proteção do serviço e dos titulares) |

**Fase 1, finalidade.** A rota precisa ser anônima (o cadastro consulta antes de a conta existir) e repassa cada CEP a um
serviço externo gratuito; sem limite, qualquer um poderia usá-la em massa. Interesse concreto, atual e lícito.

**Fase 2, necessidade.** Sem sessão, a origem de rede é o único sinal disponível; com sessão, o usuário basta e o IP não
entra. Gravar a contagem é necessário para o limite valer entre instâncias (em memória, cada servidor dava uma nova cota).
Minimização: só o código, irreversível sem a chave e sem o CEP consultado; o registro deixa de valer ao fim da janela e é
apagado em minutos com tráfego de consulta ou na limpeza diária.

**Fase 3, balanceamento e salvaguardas.** Impacto baixo: ao passar do limite, a consulta automática para por até 10 min e o
endereço continua podendo ser preenchido à mão; o cadastro nunca é bloqueado. Redes compartilhadas (NAT, CGNAT) dividem a
cota no cadastro, o que só afeta o preenchimento automático. Transparência na Política (seções 2 e 3, versão 2026-11-27).

**Conclusão preliminar:** o balanceamento é favorável. Não há risco que indique a necessidade de RIPD.

---

## 2. Dados de terceiros que aparecem nas transações importadas

| Campo | Conteúdo |
|---|---|
| Operação | Guardar e mostrar ao usuário os dados da outra parte de cada transação |
| Dados | Nome comercial, razão social e CNPJ (identificados pela Polp), tipo de pessoa, código do banco e 4 últimos dígitos da conta. CPF e agência chegam da Polp e são descartados |
| Titulares | Pessoas físicas e representantes de empresas que pagam ou recebem do usuário |
| Finalidade | Mostrar ao próprio usuário o extrato dele e os detalhes de cada transação |
| Hipótese | Legítimo interesse do controlador e do usuário (art. 7º, IX) |

**Fase 1, finalidade.** Quem contratou o serviço precisa saber com quem transacionou. A informação já está no
extrato que o banco fornece ao próprio usuário.

**Fase 2, necessidade.** Sem a outra parte, o extrato perde utilidade. A minimização já existe: o CPF e a agência não
são guardados, a conta fica só com 4 dígitos e tudo é cifrado em repouso. Nada é usado para contato, perfil ou
publicidade.

**Fase 3, balanceamento e salvaguardas.** O terceiro tende a esperar que seu nome apareça no extrato de quem pagou ou
recebeu. O impacto é baixo, porque só o titular da conta vê os dados, e o isolamento por usuário é testado. As
salvaguardas são cifragem, isolamento, retenção ligada à conexão (desconexão, fim da autorização ou prazo do histórico)
e transparência na Política.

**Lacuna:** não existe um meio próprio para o terceiro se opor, além do canal de privacidade.

**Conclusão preliminar:** o balanceamento é favorável.

---

## 3. Códigos derivados do CPF e da conta do destinatário (só contas CNPJ)

| Campo | Conteúdo |
|---|---|
| Operação | Calcular e guardar HMAC-SHA256 do CPF e da conta completa do destinatário de cada transação, com chave secreta e o id da empresa (`EmployeeKeys.CpfLookupInput`, `Transaction.CounterpartyCpfHash`/`CounterpartyAccountHash`) |
| Dados | CPF e conta completa do destinatário, enviados pelo banco (só os códigos são guardados) |
| Titulares | Destinatários de pagamentos da empresa: funcionários e qualquer outra pessoa física que receba dela |
| Finalidade | Identificar, para a empresa, pagamentos aos funcionários que ela mesma cadastrou (`SupplierPaymentMatcher.MatchEmployee`) |
| Hipótese | Legítimo interesse do controlador e da empresa usuária (art. 7º, IX) |

**Fase 1, finalidade.** A empresa quer saber quais funcionários já receberam no mês sem conferir o extrato
manualmente. É um interesse concreto e lícito, ligado à gestão da folha.

**Fase 2, necessidade.** O CPF e a conta são os únicos identificadores exatos que o banco envia (a Polp v2 não envia a
chave Pix). Usar nomes seria menos preciso e mais arriscado. A minimização já existe: o dado em claro não é guardado; o
código é calculado por empresa, então não serve para cruzar dados entre empresas; o recurso existe só para CNPJ; e
nome, descrição e classificação da Polp nunca entram na comparação.

**Fase 3, balanceamento e salvaguardas.**
- **Pontos de atenção:**
  - o código é calculado para todo destinatário pessoa física de uma saída, não só para funcionários (desde
    19/11/2026 nunca para entradas, isto é, para quem paga a empresa);
  - o CPF tem poucas combinações possíveis: com a chave, é possível testar CPFs, então isto é pseudonimização, não
    anonimização;
  - o tratamento pode ser em grande escala (milhares de empresas).
- **Salvaguardas:**
  - chave secreta fora do banco de dados, com rotação prevista (`Encryption:LookupKeys`);
  - código por empresa;
  - exibição só para a empresa;
  - quando há mais de um candidato, nenhum funcionário é identificado;
  - o resultado é informado como "identificado", sem afirmar quitação;
  - a marcação manual da empresa prevalece;
  - retenção junto da transação;
  - transparência na Política (seções 2 e 3).
- **Expectativa do titular:** um funcionário tende a esperar que o empregador confira os pagamentos feitos a ele. Um
  terceiro sem relação de emprego não tem essa expectativa, mas para ele o código fica sem uso, porque não corresponde a
  nenhum cadastro.

**Conclusão preliminar:** o balanceamento parece favorável com as salvaguardas atuais. Duas pendências pedem decisão:

- (a) avaliar se o código deve ser calculado só quando a empresa tem funcionários cadastrados, reduzindo o tratamento
  de terceiros sem relação de emprego;
- (b) elaborar um Relatório de Impacto (RIPD, art. 38), que a ANPD pode exigir para tratamento baseado em legítimo
  interesse (art. 10, § 3º), por causa da escala e do uso de CPF de terceiros.

Nenhuma das duas mudanças foi implementada nesta etapa.
