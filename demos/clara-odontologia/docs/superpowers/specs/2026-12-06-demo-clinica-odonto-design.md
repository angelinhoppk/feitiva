# Demo Feitiva — Clínica odontológica (site + painel)

Data: 06/12/2026 · Status: aguardando aprovação do Angelo

## Por quê
Demo de vitrine para o Angelo e o sócio mostrarem a dentistas e venderem site + painel. Não é cliente real: todos os dados são fictícios. O dentista precisa olhar e pensar "isso é feito para dentista".

## Objetivos
- Site do paciente que vende os tratamentos e capta pedidos de avaliação
- Painel de um único usuário (o dentista dono de consultório pequeno), que mostra o caminho completo: agendamento → confirmação → chegada → ficha/odontograma → orçamento → atendimento → cobrança → retorno
- Rodar ao vivo durante a apresentação, com dados fictícios prontos

## Fora da demo (vender como "próximas versões")
Várias unidades, perfis por função, convênios/TISS, laboratório, estoque, esterilização, repasses, nota fiscal, portal do paciente, assinatura eletrônica, periodontograma, módulos por especialidade, IA.

## O que não pode acontecer (anti-objetivos)
- Parecer sistema genérico de agenda ou de barbearia
- Excesso de telas que deixe a apresentação confusa
- Dado real de paciente na demo

## Abordagem
Considerados:
1. Partir do Feitiva Clinic (Clínica Aurora): menor caminho
2. Partir da Ofício: tem os 3 planos, mas foi feita para barbearia
3. **Do zero, um sistema novo e com visual próprio (ESCOLHIDO pelo Angelo: "cria aí um diferente")**

## Site (paciente)
- Cabeçalho, hero com "Agendar avaliação", tratamentos (limpeza, clareamento, implante, alinhadores, canal), antes/depois, dentista, convênios aceitos, depoimentos, mapa, WhatsApp flutuante
- Agendamento: o paciente escolhe o tratamento e o dia → o pedido cai no painel → o dentista confirma e envia o WhatsApp com um toque (link wa.me, sem automação)

## Painel (1 login)
- **Início:** pacientes de hoje, próximo paciente, quem chegou, pedidos do site esperando confirmação, retornos pendentes
- **Agenda:** calendário grande com o mês inteiro (contagem e status por dia); ao clicar no dia, abre a lista. Status: agendado, confirmado, aguardando, em atendimento, finalizado, faltou, cancelado. Ações: confirmar, remarcar, cancelar, marcar falta
- **Pacientes:** cadastro com responsável (criança), busca com ou sem acento e por telefone em qualquer formato, alergias como "sim / não / não informado", linha do tempo de atendimentos, idade calculada
- **Odontograma simples:** dentição permanente com numeração FDI; clique no dente → existente / planejado / realizado, com símbolo além da cor; ligado ao orçamento
- **Orçamento:** itens (por dente ou gerais), aprovação parcial, o que falta fazer e o que já foi pago
- **Financeiro simples:** recebido hoje e no mês, quem está devendo, pagamento dividido (Pix + cartão)
- **Relatórios:** faltas, orçamentos aprovados × apresentados, pacientes sem retorno, de onde vieram os pacientes
- **Detalhes:** dia da semana junto da data, "salvando / salvo / falhou", copiar endereço, formato brasileiro

## Visual (definido pelo Angelo)
Fundo #F6F7F4 · cartões #FFFFFF · texto #1B1C1E · secundário #52605D · bordas #D6DEDA · ação #155B54 · ativo #E3F1ED.
Status com texto: Agendado #285B84, Confirmado #246547, Aguardando #805500, Em atendimento #634A86, Cancelado #58615F. Vermelho #A52D35 só para alerta e conflito. Âmbar Feitiva #E0891F só na marca.

## Proteções obrigatórias (pedido do Angelo, 06/12)
**Agendamento pelo site**
- O formulário pede nome, CPF (com validação dos dígitos), e-mail e WhatsApp. Decisão do Claude: aceitar qualquer e-mail, não só Gmail, para não perder paciente.
- Contra vários agendamentos: só um pedido em aberto por CPF. Limite de pedidos por telefone/IP/hora. O botão trava depois do clique, e uma chave única evita que um clique duplo crie dois pedidos. Campo-isca e Cloudflare Turnstile contra robôs.
- Conflito de horário bloqueado no banco: uma restrição impede duas consultas no mesmo horário, mesmo com duas abas abertas.
- O paciente é identificado pelo CPF, o que impede cadastro duplicado (o mesmo CPF vira o mesmo paciente).
- Datas sempre no fuso America/Sao_Paulo. Domingo, feriado e horário passado não podem ser escolhidos.
- Supabase com RLS: o site só consegue criar pedido, nunca ler dados. O painel exige login.

**Cookies e LGPD**
- Banner completo com Aceitar todos / Recusar / Personalizar, com as categorias Necessários (sempre ligado), Estatística e Marketing.
- Nenhum script de estatística ou marketing carrega antes do aceite.
- O consentimento fica registrado (data, versão, escolhas) e pode ser reaberto pelo link "Preferências de cookies" no rodapé.
- Páginas de Política de Privacidade e de Cookies (texto modelo, com aviso para revisão jurídica).
- Caixa de consentimento no formulário explicando para que servem o CPF e os dados de contato.

**Painel**
- Sessão expira e "salvando / salvo / falhou" aparece na tela.
- Confirmar duas vezes não manda dois WhatsApps.
- Remarcar guarda o horário anterior.

## Fotos
Fotos de referência do Unsplash (consultório, sorrisos, equipe), com os créditos guardados. Pessoas sempre genéricas, nunca de pessoas conhecidas.

## Ordem
1. Layout no Claude Design (tela inicial, agenda do mês, ficha com odontograma, home do site) para aprovação
2. Depois, o código

## Decisões do Claude (podem ser corrigidas)
- Usuário único = dentista dono de consultório pequeno
- Stack: React + Vite + Supabase, no projeto existente "angelinhoppk's Project" (schema `clara`, sem projeto novo por causa do plano grátis), publicado em clara.feitiva.com.br
- Nome fictício proposto: "Clara Odontologia" (clara.feitiva.com.br)
- O site usa a mesma paleta, com o verde-petróleo como cor principal
- Vitrine com 3 opções (landing / institucional / com painel), como na Ofício
- Bloqueio de conflito de horário feito no banco
- Login de demo com dados fictícios já carregados
