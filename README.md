# PREVYA

Rede social só de música — guias, prévias e letras de artistas, beatmakers,
produtores, engenheiros de mix e curiosos. **Ouça antes de sair.**
Sem conversa privada: é feed de música + post escrito, voto sai/não sai e
comentário curto.

- Site: https://prevya.kynoslabs.com.br/ (GitHub Pages, branch `main`, raiz)
- Banco: Supabase (projeto próprio, separado do Drop) — schema em
  [`supabase/schema.sql`](supabase/schema.sql), áudio/capa/foto no Storage
  (buckets `prevya-audio`, `prevya-capas`, `prevya-avatars`).
- Cadastro: e-mail + senha, sem confirmação de e-mail, com função no perfil
  (artista, beatmaker, produtor, engenheiro de mix, curioso).
- Layout Instagram com identidade steampunk roxo/arcane: desktop com trilho
  de ícones à esquerda, feed no centro e sugestões à direita; celular com
  topo enxuto, círculos de guias novas e navegação inferior fixa. Home abre
  direto no feed, sem hero.
- Postar música/guia (áudio até 20 MB, capa opcional) e post escrito;
  autor edita/apaga o próprio post. Card com capa quadrada, play por cima,
  curtir/comentar/compartilhar/salvar, voto sai/não sai com contagens,
  comentários curtos, seguir, notificações e descoberta com busca.

## Regras da casa

- Post de música/guia dura **60 dias**; post escrito (texto/letra/ideia),
  **30 dias**. Depois expira e sai do feed sozinho.
- Todo post mostra data e hora de lançamento (registro de anterioridade).
- **Direitos autorais:** o conteúdo postado **não está protegido por registro
  de direitos autorais** — poste com cuidado. O aviso completo fica na tela
  de postar; a data/hora do post não substitui o registro oficial.

## Etapas

1. Cadastro/perfil/funções + feed ✅
2. Layout Instagram + postar música/texto + voto/curtir/salvar/comentário/
   seguir/notificações ← atual
3. Dashboard admin/moderação (posts, comentários, usuários, votos, denúncias)

O schema já nasce completo; a interface liga etapa por etapa.
Delta pendente de aplicação: [`supabase/delta-salvos.sql`](supabase/delta-salvos.sql)
(tabela `prevya_salvos` do botão salvar — já incluída no schema completo).
