/* PREVYA — perfil Instagram: foto, nome, função, bio, contadores
   clicáveis (seguidores/seguindo), seguir funcionando, grade 3 colunas
   e aba Salvos só pro dono. */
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
    var souEu = ctx.perfil && ctx.perfil.user_id === perfil.user_id;
    var seguindoIds = await prevyaIdsSeguindo();
    var jaSigo = seguindoIds.indexOf(perfil.user_id) !== -1;

    var contagens = await Promise.all([
      prevyaContar("/rest/v1/prevya_posts?select=id" + filtroPosts),
      prevyaContar("/rest/v1/prevya_seguidores?seguido_id=eq." + perfil.user_id + "&select=seguidor_id"),
      prevyaContar("/rest/v1/prevya_seguidores?seguidor_id=eq." + perfil.user_id + "&select=seguido_id")
    ]);

    estado.remove();
    document.getElementById("perfil").innerHTML =
      '<section class="perfil-cabeca">' + prevyaAvatar(perfil, true) +
      '<div class="perfil-identidade"><h1>' + esc(perfil.nome) + prevyaSeloFuncao(perfil.funcao) + "</h1>" +
      '<p class="perfil-usuario">@' + esc(perfil.usuario) + "</p>" +
      '<div class="perfil-contadores">' +
      "<div><b>" + contagens[0] + "</b><span>posts</span></div>" +
      '<button type="button" id="ver-seguidores"><b id="cont-seguidores">' + contagens[1] +
      "</b><span>seguidores</span></button>" +
      '<button type="button" id="ver-seguindo"><b>' + contagens[2] +
      "</b><span>seguindo</span></button></div></div></section>" +
      '<section class="perfil-info">' +
      (perfil.bio ? '<p class="perfil-bio">' + esc(perfil.bio) + "</p>" : "") +
      '<p class="perfil-usuario" style="margin-top:8px">na PREVYA desde ' +
      esc(prevyaQuando(perfil.criado_em).split(" às")[0]) + "</p>" +
      '<div class="perfil-acoes">' +
      (souEu
        ? '<a class="btn" href="editar-perfil.html">Editar perfil</a>'
        : prevyaBotaoSeguir(perfil, jaSigo)) +
      '<button type="button" class="btn" id="compartilhar-perfil">Compartilhar perfil</button>' +
      "</div></section>";
    document.getElementById("compartilhar-perfil").addEventListener("click", async function () {
      var url = new URL("perfil.html?u=" + encodeURIComponent(perfil.usuario), location.href).href;
      try {
        if (navigator.share) { await navigator.share({ title: perfil.nome + " na PREVYA", url: url }); return; }
        throw new Error("sem share");
      } catch (e) {
        if (e && e.name === "AbortError") return;
        try {
          await navigator.clipboard.writeText(url);
          prevyaToast("Link do perfil copiado.");
        } catch (e2) { prevyaToast(url); }
      }
    });

    document.addEventListener("prevya-seguir", function (e) {
      if (e.detail.user_id !== perfil.user_id) return;
      var el = document.getElementById("cont-seguidores");
      if (el) el.textContent = String(Math.max(0, Number(el.textContent) + (e.detail.seguindo ? 1 : -1)));
    });

    async function listaPessoas(titulo, caminho, campo) {
      var f = prevyaFolha(titulo, '<p class="estado">Carregando…</p>');
      try {
        var rr = await prevyaRest(caminho);
        var pessoas = (rr.dados || []).map(function (l) { return l[campo]; }).filter(Boolean);
        var ids = await prevyaIdsSeguindo();
        f.fundo.querySelector(".folha").innerHTML =
          f.fundo.querySelector(".folha-topo").outerHTML +
          (pessoas.length
            ? pessoas.map(function (p) {
                return prevyaLinhaPessoa(p, ids.indexOf(p.user_id) !== -1);
              }).join("")
            : '<p class="estado">Ninguém por aqui ainda.</p>');
        f.fundo.querySelector(".folha-x").addEventListener("click", f.fechar);
      } catch (e) {
        f.fundo.querySelector(".estado").textContent = "Não deu pra carregar agora.";
      }
    }
    var SEL = "(user_id,nome,usuario,funcao,foto_url)";
    document.getElementById("ver-seguidores").addEventListener("click", function () {
      listaPessoas("Seguidores",
        "/rest/v1/prevya_seguidores?seguido_id=eq." + perfil.user_id +
        "&select=pessoa:prevya_perfis!prevya_seguidores_seguidor_id_fkey" + SEL +
        "&order=criado_em.desc&limit=200", "pessoa");
    });
    document.getElementById("ver-seguindo").addEventListener("click", function () {
      listaPessoas("Seguindo",
        "/rest/v1/prevya_seguidores?seguidor_id=eq." + perfil.user_id +
        "&select=pessoa:prevya_perfis!prevya_seguidores_seguido_id_fkey" + SEL +
        "&order=criado_em.desc&limit=200", "pessoa");
    });

    /* Grade: posts do perfil; dono também vê Salvos. */
    var grade = document.getElementById("grade");
    var vazioCaixa = document.getElementById("posts-vazio");
    function vazioGrade(texto) {
      grade.innerHTML = "";
      vazioCaixa.innerHTML = '<div class="vazio" style="margin-top:18px"><h3>Nada por aqui</h3><p>' +
        esc(texto) + "</p></div>";
    }
    function primeiroPost() {
      grade.innerHTML = "";
      vazioCaixa.innerHTML = '<div class="primeiro-post"><h3>Crie seu primeiro post</h3>' +
        "<p>Posta tua guia ou um texto e recebe o voto sai ou não sai da galera.</p>" +
        '<a class="btn btn-primario" href="postar.html">Criar</a></div>';
    }
    async function mostrarPosts() {
      var rp = await prevyaRest("/rest/v1/prevya_posts?select=*" + filtroPosts +
        "&order=criado_em.desc&limit=60");
      var posts = rp.dados || [];
      if (!posts.length) {
        if (souEu) primeiroPost();
        else vazioGrade("Quando " + perfil.nome + " postar uma guia, ela aparece aqui.");
      } else {
        vazioCaixa.innerHTML = "";
        grade.innerHTML = posts.map(prevyaTilePost).join("");
      }
    }
    async function mostrarSalvos() {
      try {
        var rs = await prevyaRest("/rest/v1/prevya_salvos?user_id=eq." + perfil.user_id +
          "&select=criado_em,post:prevya_posts!prevya_salvos_post_id_fkey(*)" +
          "&order=criado_em.desc&limit=60");
        var posts = (rs.dados || []).map(function (l) { return l.post; }).filter(function (p) {
          return p && p.status === "ativo" && new Date(p.expira_em) > new Date();
        });
        if (!posts.length) {
          vazioGrade("Post que você salvar com o marcador aparece aqui, só pra você.");
        } else {
          vazioCaixa.innerHTML = "";
          grade.innerHTML = posts.map(prevyaTilePost).join("");
        }
      } catch (e) {
        vazioGrade("Salvos ainda não ligaram no banco. Tenta de novo já já.");
      }
    }
    var ICO_GRADE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4zM4 10h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4zM4 16h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4z"/></svg>';
    if (souEu) {
      document.getElementById("grade-abas").innerHTML =
        '<div class="grade-abas" role="tablist" aria-label="Posts do perfil">' +
        '<button type="button" class="grade-aba" id="grade-posts" aria-selected="true" aria-label="Meus posts">' + ICO_GRADE + "</button>" +
        '<button type="button" class="grade-aba" id="grade-salvos" aria-selected="false" aria-label="Posts salvos">' +
        PREVYA_ICO.salvar + "</button></div>";
      var bPosts = document.getElementById("grade-posts");
      var bSalvos = document.getElementById("grade-salvos");
      bPosts.addEventListener("click", function () {
        bPosts.setAttribute("aria-selected", "true");
        bSalvos.setAttribute("aria-selected", "false");
        mostrarPosts();
      });
      bSalvos.addEventListener("click", function () {
        bSalvos.setAttribute("aria-selected", "true");
        bPosts.setAttribute("aria-selected", "false");
        mostrarSalvos();
      });
    }
    await mostrarPosts();
  } catch (e) {
    estado.textContent = "Não deu pra carregar esse perfil agora. Tenta de novo já já.";
  }
})();
