# PREVYA

Rede social só de música — guias, prévias e letras de artistas, beatmakers,
produtores, engenheiros de mix e curiosos. **Ouça antes de sair.**

- Site: https://prevya.kynoslabs.com.br/ (GitHub Pages, branch `main`, raiz)
- Banco: Supabase (projeto próprio, separado do Drop) — schema em
  [`supabase/schema.sql`](supabase/schema.sql), áudio/capa/foto no Storage.
- Cadastro: e-mail + senha, sem confirmação de e-mail. No cadastro a pessoa
  escolhe a função, que aparece no perfil.
- UX de rede social: feed vertical com rolagem contínua, círculos de guias
  novas no topo (estilo stories), capa quadrada com play por cima, ações nas
  posições do Instagram (curtir/comentar/compartilhar + voto sai/não sai em
  destaque), perfil com grade de capas 3 colunas, navegação inferior fixa no
  celular (feed, descoberta, postar, notificações, perfil) e descoberta com
  busca por artista, estilo e função — tudo com visual steampunk roxo/arcane.

## Regras da casa

- Post de música/guia dura **60 dias**; post escrito (texto/letra/ideia),
  **30 dias**. Depois expira e sai do feed sozinho.
- Todo post mostra data e hora de lançamento (registro de anterioridade).
- **Direitos autorais:** o conteúdo postado **não está protegido por registro
  de direitos autorais** — poste com cuidado. A data/hora do post não
  substitui o registro oficial.

## Etapas

1. Cadastro/perfil/funções + feed ← atual
2. Post de música e escrito, com validade 60/30 dias e timestamp
3. Voto positivo/negativo, curtir, comentários, seguir, notificações
4. Dashboard admin/moderação (posts, comentários, usuários, votos, denúncias)

O schema já nasce completo pras 4 etapas; a interface liga etapa por etapa.
