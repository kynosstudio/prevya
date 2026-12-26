/* PREVYA — post por link direto: card completo + comentários abertos. */
(async function () {
  "use strict";
  await prevyaMontarChrome("feed");
  var estado = document.getElementById("post-estado");
  var id = new URLSearchParams(location.search).get("id") || "";

  if (!id) {
    estado.innerHTML = 'Post não informado. <a href="./">Voltar pro feed</a>';
    return;
  }
  if (!prevyaConfigOk()) {
    estado.textContent = "A PREVYA está em preparação: posts abrem quando o banco for ligado.";
    return;
  }
  try {
    var r = await prevyaRest("/rest/v1/prevya_posts?select=*,autor:prevya_perfis!prevya_posts_autor_id_fkey(user_id,nome,usuario,funcao,foto_url)" +
      "&id=eq." + encodeURIComponent(id));
    var post = r.dados && r.dados[0];
    if (!post || post.status !== "ativo" || new Date(post.expira_em) <= new Date()) {
      estado.innerHTML = "Esse post não está mais no ar — pode ter expirado " +
        "(música dura 60 dias, texto 30) ou sido removido. " +
        '<a href="descoberta.html">Ver guias novas</a>';
      return;
    }
    document.title = (post.titulo || "Post") + " — PREVYA";
    await Promise.all([prevyaCarregarContadores([post]), prevyaCarregarInteracoes([post])]);
    estado.remove();
    var caixa = document.getElementById("post");
    caixa.innerHTML = prevyaCardPost(post, { comentariosAbertos: true });
    prevyaLigarPlayers(caixa);
  } catch (e) {
    estado.textContent = "Não deu pra carregar esse post agora. Tenta de novo já já.";
  }
})();
