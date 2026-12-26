/* PREVYA — home = feed limpo: círculos de guias novas, abas
   Seguindo|Descoberta, posts verticais com rolagem contínua. Sem hero. */
(async function () {
  "use strict";
  var ctx = await prevyaMontarChrome("feed");

  var abaSeg = document.getElementById("aba-seguindo");
  var abaDesc = document.getElementById("aba-descoberta");
  var painelSeg = document.getElementById("painel-seguindo");
  var painelDesc = document.getElementById("painel-descoberta");
  function mostrar(qual) {
    var seg = qual === "seguindo";
    abaSeg.setAttribute("aria-selected", String(seg));
    abaDesc.setAttribute("aria-selected", String(!seg));
    painelSeg.hidden = !seg;
    painelDesc.hidden = seg;
  }
  abaSeg.addEventListener("click", function () { mostrar("seguindo"); });
  abaDesc.addEventListener("click", function () { mostrar("descoberta"); });

  function vazio(titulo, texto, botao) {
    return '<div class="vazio"><h3>' + esc(titulo) + "</h3><p>" + esc(texto) + "</p>" +
      (botao || "") + "</div>";
  }

  var storiesCaixa = document.getElementById("stories");
  function montarStories(itens) {
    var proprio = ctx.perfil
      ? '<a class="story story-proprio" href="postar.html" aria-label="Postar sua guia">' +
        '<span class="story-anel story-anel-proprio">' + prevyaAvatar(ctx.perfil) +
        '<span class="story-mais" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg></span></span>' +
        '<span class="nome">Sua guia</span></a>'
      : "";
    if (!itens.length && !proprio) {
      storiesCaixa.outerHTML = '<p class="stories-vazio">Quem postar guia nova aparece aqui em cima, nos círculos.</p>';
      return;
    }
    storiesCaixa.innerHTML = proprio + itens.map(function (item) {
      var p = item.perfil || {};
      var curto = (p.nome || p.usuario || "?").split(" ")[0];
      return '<a class="story" href="' + esc(item.href) + '">' +
        '<span class="story-anel">' + prevyaAvatar(p) + "</span>" +
        '<span class="nome">' + esc(curto) + "</span></a>";
    }).join("");
  }

  var postsEstado = document.getElementById("posts-estado");
  var segConteudo = document.getElementById("seguindo-conteudo");

  if (!prevyaConfigOk()) {
    montarStories([]);
    postsEstado.outerHTML = vazio("A oficina está abrindo",
      "As primeiras prévias aparecem aqui assim que a PREVYA ligar o banco de dados.");
    segConteudo.innerHTML = vazio("Entre pra montar seu feed",
      "Seguindo artistas e produtores, as prévias deles aparecem aqui.",
      '<a class="btn btn-primario" href="entrar.html">Criar conta grátis</a>');
    return;
  }

  var SELECT_POST = "select=*,autor:prevya_perfis!prevya_posts_autor_id_fkey(user_id,nome,usuario,funcao,foto_url)";
  var PAGINA = 10;

  function carregador(caixa, sentinela, filtroExtra, aoPrimeiraPagina) {
    var offset = 0, carregando = false, acabou = false, total = 0;
    async function carregar() {
      if (carregando || acabou) return;
      carregando = true;
      try {
        var agora = new Date().toISOString();
        var r = await prevyaRest("/rest/v1/prevya_posts?" + SELECT_POST +
          "&status=eq.ativo&expira_em=gt." + encodeURIComponent(agora) + filtroExtra +
          "&order=criado_em.desc&limit=" + PAGINA + "&offset=" + offset);
        var posts = r.dados || [];
        await Promise.all([prevyaCarregarContadores(posts), prevyaCarregarInteracoes(posts)]);
        if (posts.length) {
          caixa.insertAdjacentHTML("beforeend", posts.map(function (p) {
            return prevyaCardPost(p);
          }).join(""));
          prevyaLigarPlayers(caixa);
          total += posts.length;
          offset += posts.length;
        }
        if (posts.length < PAGINA) acabou = true;
        if (aoPrimeiraPagina) { var f = aoPrimeiraPagina; aoPrimeiraPagina = null; f(posts, total); }
      } catch (e) {
        acabou = true;
        if (aoPrimeiraPagina) { var f2 = aoPrimeiraPagina; aoPrimeiraPagina = null; f2(null, total); }
      }
      carregando = false;
    }
    if ("IntersectionObserver" in window && sentinela) {
      new IntersectionObserver(function (entradas) {
        if (entradas[0].isIntersecting) carregar();
      }, { rootMargin: "600px" }).observe(sentinela);
    }
    return { carregar: carregar };
  }

  /* Descoberta: posts novos de todo mundo. */
  var caixaPosts = document.getElementById("posts");
  var feedFim = document.getElementById("feed-fim");
  var desc = carregador(caixaPosts, document.getElementById("sentinela"), "",
    function (posts) {
      if (posts === null) {
        postsEstado.textContent = "Não deu pra carregar as prévias agora. Tenta de novo já já.";
        montarStories([]);
        return;
      }
      if (!posts.length) {
        postsEstado.outerHTML = vazio("Nenhuma prévia no ar ainda",
          "A primeira guia postada aparece aqui, com play na cara e data/hora de lançamento.",
          ctx.perfil ? '<a class="btn btn-primario" href="postar.html">Postar a primeira guia</a>'
                     : '<a class="btn btn-primario" href="entrar.html">Criar conta e postar</a>');
      } else {
        postsEstado.remove();
        feedFim.hidden = false;
        feedFim.textContent = "Você viu as prévias mais novas. Post novo entra no topo.";
      }
      var vistos = {}, itens = [];
      posts.forEach(function (post) {
        var a = post.autor || {};
        if (a.usuario && !vistos[a.usuario]) {
          vistos[a.usuario] = 1;
          itens.push({ perfil: a, href: "post.html?id=" + post.id });
        }
      });
      if (itens.length) montarStories(itens);
      else carregarStoriesDePerfis();
    });
  desc.carregar();

  async function carregarStoriesDePerfis() {
    try {
      var r = await prevyaRest("/rest/v1/prevya_perfis?select=nome,usuario,funcao,foto_url" +
        "&order=criado_em.desc&limit=12");
      montarStories((r.dados || []).map(function (p) {
        return { perfil: p, href: "perfil.html?u=" + encodeURIComponent(p.usuario) };
      }));
    } catch (e) { montarStories([]); }
  }

  /* Seguindo: só posts de quem eu sigo. */
  if (!ctx.sessao) {
    segConteudo.innerHTML = vazio("Entre pra montar seu feed",
      "Seguindo artistas e produtores, as prévias deles aparecem aqui.",
      '<a class="btn btn-primario" href="entrar.html">Criar conta grátis</a>');
  } else if (ctx.perfil) {
    var ids = await prevyaIdsSeguindo();
    if (!ids.length) {
      segConteudo.innerHTML = vazio("Você ainda não segue ninguém",
        "Segue a galera abaixo e as prévias novas deles aparecem nesta aba.") +
        '<h2 class="secao">Sugestões para você</h2><div id="seguindo-sugestoes"></div>';
      prevyaCarregarSugestoes(document.getElementById("seguindo-sugestoes"), 8);
    } else {
      mostrar("seguindo");
      var seg = carregador(document.getElementById("posts-seguindo"),
        document.getElementById("sentinela-seguindo"),
        "&autor_id=in.(" + ids.join(",") + ")",
        function (posts) {
          if (!posts || !posts.length) {
            segConteudo.innerHTML = vazio("Sem prévia nova por aqui",
              "Quem você segue ainda não postou, ou a prévia já expirou. Dá uma olhada na Descoberta.");
          }
        });
      seg.carregar();
    }
  }
})();
