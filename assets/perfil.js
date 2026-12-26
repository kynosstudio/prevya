/* PREVYA — perfil estilo rede social: foto redonda, contadores
   Posts/Seguidores/Seguindo, botão seguir, grade de capas 3 colunas. */
(async function () {
  "use strict";
  var ctx = await prevyaMontarChrome("perfil");
  var estado = document.getElementById("perfil-estado");
  var usuario = (new URLSearchParams(location.search).get("u") || "").replace(/^@/, "").toLowerCase();

  if (!usuario) {
    estado.innerHTML = 'Perfil não informado. <a href="./">Voltar pro feed</a>';
    return;
  }
  if (!prevyaConfigOk()) {
    estado.textContent = "A PREVYA está em preparação: perfis abrem quando o banco for ligado.";
    return;
  }

  async function contar(caminho) {
    try {
      var r = await prevyaRest(caminho, { headers: { Prefer: "count=exact", Range: "0-0" } });
      var faixa = r.headers.get("content-range") || "";
      var total = Number(faixa.split("/")[1]);
      return isFinite(total) ? total : (r.dados || []).length;
    } catch (e) { return 0; }
  }

  try {
    var r = await prevyaRest("/rest/v1/prevya_perfis?usuario=eq." +
      encodeURIComponent(usuario) + "&select=*");
    var perfil = r.dados && r.dados[0];
    if (!perfil) {
      estado.innerHTML = 'Ninguém com @' + esc(usuario) + ' por aqui. <a href="./">Voltar pro feed</a>';
      return;
    }
    document.title = perfil.nome + " (@" + perfil.usuario + ") — PREVYA";
    var agora = new Date().toISOString();
    var filtroPosts = "&autor_id=eq." + perfil.user_id + "&status=eq.ativo&expira_em=gt." +
      encodeURIComponent(agora);
    var seguidores = await contar("/rest/v1/prevya_seguidores?seguido_id=eq." + perfil.user_id + "&select=seguidor_id");
    var seguindo = await contar("/rest/v1/prevya_seguidores?seguidor_id=eq." + perfil.user_id + "&select=seguido_id");
    var totalPosts = await contar("/rest/v1/prevya_posts?select=id" + filtroPosts);
    var souEu = ctx.perfil && ctx.perfil.user_id === perfil.user_id;

    estado.remove();
    document.getElementById("perfil").innerHTML =
      '<section class="perfil-cabeca">' + prevyaAvatar(perfil, true) +
      '<div class="perfil-contadores">' +
      "<div><b>" + totalPosts + "</b><span>Posts</span></div>" +
      "<div><b>" + seguidores + "</b><span>Seguidores</span></div>" +
      "<div><b>" + seguindo + "</b><span>Seguindo</span></div></div></section>" +
      '<section class="perfil-info"><h1>' + esc(perfil.nome) + prevyaSeloFuncao(perfil.funcao) + "</h1>" +
      '<p class="perfil-usuario">@' + esc(perfil.usuario) +
      " · na PREVYA desde " + esc(prevyaQuando(perfil.criado_em).split(" às")[0]) + "</p>" +
      (perfil.bio ? '<p class="perfil-bio">' + esc(perfil.bio) + "</p>" : "") +
      (souEu
        ? '<a class="btn perfil-acao" href="editar-perfil.html">Editar perfil</a>'
        : '<button type="button" class="btn btn-primario perfil-acao" id="btn-seguir">Seguir</button>') +
      "</section>";
    var btnSeguir = document.getElementById("btn-seguir");
    if (btnSeguir) {
      btnSeguir.addEventListener("click", function () {
        prevyaToast("Seguir chega na próxima etapa.");
      });
    }

    var rp = await prevyaRest("/rest/v1/prevya_posts?select=*" + filtroPosts +
      "&order=criado_em.desc&limit=60");
    var posts = rp.dados || [];
    var grade = document.getElementById("grade");
    if (!posts.length) {
      document.getElementById("posts-vazio").innerHTML =
        '<div class="vazio" style="margin-top:18px"><h3>Nenhuma prévia no ar</h3><p>' +
        (souEu ? "Quando você postar sua primeira guia, ela aparece aqui com data e hora de lançamento."
               : "Quando " + esc(perfil.nome) + " postar uma guia, ela aparece aqui.") + "</p></div>";
    } else {
      grade.innerHTML = posts.map(function (post) {
        var play = post.audio_url
          ? '<span class="tile-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg></span>'
          : "";
        var miolo;
        if (post.tipo === "texto") {
          miolo = '<span class="tile-texto">' +
            (post.titulo ? "<strong>" + esc(post.titulo) + "</strong>" : "") +
            "<span>" + esc((post.letra || post.descricao || "").slice(0, 90)) + "</span></span>";
        } else if (post.capa_url) {
          miolo = '<img src="' + esc(post.capa_url) + '" alt="Capa de ' +
            esc(post.titulo || "guia") + '" loading="lazy">';
        } else {
          miolo = '<span class="tile-vazio"><strong>' + esc(post.titulo || "Guia") + "</strong>" +
            (post.estilo ? "<span>" + esc(post.estilo) + "</span>" : "") + "</span>";
        }
        return '<a href="post.html?id=' + esc(post.id) + '" aria-label="' +
          esc(post.titulo || "Abrir post") + '">' + miolo + play + "</a>";
      }).join("");
    }
  } catch (e) {
    estado.textContent = "Não deu pra carregar esse perfil agora. Tenta de novo já já.";
  }
})();
