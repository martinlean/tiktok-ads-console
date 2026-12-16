# E-mails automáticos

Todos os textos ficam em `src/services/emails.js`, no bloco `TEXTOS`.
Para ver como cada um fica, entre como admin e abra `/api/admin/emails/<tipo>`.

| Tipo | Quando sai | Quem envia |
|---|---|---|
| `boas_vindas` | assim que a conta é criada | site (cadastro) |
| `pagamento_ok` | quando um pagamento é aplicado (Pix na tela, webhook ou pago antes do cadastro) | site |
| `senha` | "esqueci a senha" | site |
| `teste_acaba` | 2 dias antes do fim do teste (`LEMBRETE_DIAS.teste`) | worker, a cada 30 min |
| `teste_acabou` | até 3 dias depois do fim do teste | worker |
| `plano_vence` | 3 dias antes do fim do plano pago (`LEMBRETE_DIAS.plano`) | worker |
| `plano_venceu` | até 3 dias depois do fim do plano | worker |
| `lote_pronto` | quando um lote termina de subir (um e-mail por lote, com os erros) | worker, a cada 10 min |
| `regra` | a regra automática pausou/religou (ou sugeriu, no modo aviso); no máximo 1 por hora | worker |
| `conexao_caiu` | a autorização do TikTok venceu ou foi revogada; no máximo 1 por dia por conexão | worker |
| `catalogo` | quando o TikTok termina de analisar um catálogo enviado (nada mais aguardando): disponíveis, reprovados e até 5 motivos. Também vai no Telegram | worker (confere a cada 15 min enquanto houver produto em análise) |
| `resumo` | segunda depois das 8h (Brasília): gasto, vendas, ROI vs semana anterior, top 5 campanhas, campanhas sem venda | worker |

Os 4 últimos só saem para clientes com acesso ativo, e cada cliente liga/desliga em **Ajustes › E-mails de aviso**. Erro de configuração do servidor (ex.: falta `TIKTOK_APP_ID`) não vira e-mail para o cliente.

Cada aviso é registrado em `email_log` com o cliente, o tipo e a data do ciclo, então nunca sai duas vezes no mesmo ciclo. Se o envio falha, o registro é apagado e o worker tenta de novo na volta seguinte.

**Configuração**
- **Vercel:** `RESEND_API_KEY` (chave do Resend que só envia, restrita a dmhub.digital) e `MAIL_FROM` (`Kardume <nao-responda@dmhub.digital>`).
- **Railway (worker):** as mesmas duas variáveis.

## Revisar quando o projeto estiver 100%
- [ ] **Teste grátis:** o texto diz "7 dias com tudo do plano Pro". Ajustar se `TRIAL_DAYS` ou o plano do teste mudar.
- [ ] **Cobrança recorrente:** se a renovação passar a ser automática (cartão ou Pix recorrente), trocar a frase "A renovação não é automática" e os botões "Renovar com Pix".
- [ ] **Recibo:** o texto de pagamento diz "O recibo fica em Assinatura". Se houver nota fiscal, colocar o link no e-mail.
- [ ] **Primeiros passos:** os passos das boas-vindas devem seguir o onboarding real do painel. Se o onboarding ganhar vídeo ou tutorial, colocar o link.
- [ ] **Nome no portal do TikTok:** quando o portal disser Kardume, nada muda aqui (os e-mails já usam Kardume), mas conferir o rodapé.
- [ ] **Logo:** trocar a bolinha lime do topo pela logo em imagem hospedada (PNG em dmhub.digital), quando houver versão final.
- [ ] **Suporte:** o rodapé usa `CONTACT_EMAIL`. Trocar por um e-mail de suporte dedicado, se houver.
- [ ] **Resumo semanal:** quando o painel ganhar lucro, ROI por produto ou nível de anúncio, incluir no resumo.
- [ ] **Ajustes:** a tela de Ajustes vai ser redesenhada; manter o bloco "E-mails de aviso" no desenho novo.
