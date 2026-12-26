/* PREVYA — feed estilo rede social: stories, posts verticais com rolagem
   contínua (paginação ao chegar perto do fim), abas Seguindo|Descoberta. */
(async function () {
  "use strict";
  var ctx = await prevyaMontarChrome("feed");
  document.getElementById("aviso-direitos").innerHTML = prevyaAvisoDireitosCompacto();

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
    // itens: [{perfil, href}]
    if (!itens.length) {
      storiesCaixa.outerHTML = '<p class="stories-vazio">Guias novas aparecem aqui em cima, ' +
        "nos círculos de quem postou.</p>";
      return;
    }
    storiesCaixa.innerHTML = itens.map(function (item) {
      var p = item.perfil || {};
      var curto = (p.nome || p.usuario || "?").split(" ")[0];
      return '<a class="story" href="' + esc(item.href) + '">' +
        '<span class="story-anel">' + prevyaAvatar(p) + "</span>" +
        '<span class="nome">' + esc(curto) + "</span></a>";
    }).join("");
  }

  var postsEstado = document.getElementById("posts-estado");
  var perfisEstado = document.getElementById("perfis-estado");
  var segConteudo = document.getElementById("seguindo-conteudo");

  if (!prevyaConfigOk()) {
    montarStories([]);
    postsEstado.outerHTML = vazio("A oficina está abrindo",
      "As primeiras prévias aparecem aqui assim que a PREVYA ligar o banco de dados.");
    perfisEstado.outerHTML = vazio("Perfis a caminho",
      "Artistas, beatmakers, produtores e curiosos vão aparecer aqui.");
    segConteudo.innerHTML = vazio("Entre pra montar seu feed",
      "Seguindo artistas e produtores, as prévias deles aparecem aqui.",
      '<a class="btn btn-primario" href="entrar.html">Criar conta grátis</a>');
    return;
  }

  var SELECT_POST = "select=*,autor:prevya_perfis!prevya_posts_autor_id_fkey(nome,usuario,funcao,foto_url)";
  var PAGINA = 10;

  /* Carregador paginado com rolagem contínua pra uma caixa de posts. */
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
        await prevyaCarregarContadores(posts);
        if (posts.length) {
          caixa.insertAdjacentHTML("beforeend", posts.map(prevyaCardPost).join(""));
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
    return { carregar: carregar, total: function () { return total; } };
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
          "A primeira guia postada aparece aqui, com play na cara e data/hora de lançamento.");
      } else {
        postsEstado.remove();
        feedFim.hidden = false;
        feedFim.textContent = "Você viu as prévias mais novas. Post novo entra no topo.";
      }
      /* Stories: autores das guias mais recentes, sem repetir. */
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

  /* Seguindo: posts de quem a pessoa segue (seguir liga na etapa 3,
     mas quem já tiver seguidores no banco já vê o feed certo). */
  if (!ctx.sessao) {
    segConteudo.innerHTML = vazio("Entre pra montar seu feed",
      "Seguindo artistas e produtores, as prévias deles aparecem aqui.",
      '<a class="btn btn-primario" href="entrar.html">Criar conta grátis</a>');
  } else if (ctx.perfil) {
    try {
      var rs = await prevyaRest("/rest/v1/prevya_seguidores?seguidor_id=eq." +
        ctx.perfil.user_id + "&select=seguido_id&limit=500");
      var ids = (rs.dados || []).map(function (l) { return l.seguido_id; });
      if (!ids.length) {
        segConteudo.innerHTML = vazio("Ninguém por aqui ainda",
          "Quando você seguir alguém, as prévias novas dessa pessoa aparecem nesta aba. " +
          "Por enquanto, espia a Descoberta.");
      } else {
        var seg = carregador(document.getElementById("posts-seguindo"),
          document.getElementById("sentinela-seguindo"),
          "&autor_id=in.(" + ids.join(",") + ")",
          function (posts) {
            if (!posts || !posts.length) {
              segConteudo.innerHTML = vazio("Sem prévia nova por aqui",
                "Quem você segue ainda não postou, ou a prévia já expirou. " +
                "Dá uma olhada na Descoberta.");
            }
          });
        seg.carregar();
      }
    } catch (e) {
      segConteudo.innerHTML = vazio("Não deu pra carregar",
        "Tenta de novo já já.");
    }
  }

  /* Perfis novos na descoberta. */
  try {
    var rp = await prevyaRest("/rest/v1/prevya_perfis?select=nome,usuario,funcao,bio,foto_url,criado_em" +
      "&order=criado_em.desc&limit=12");
    var perfis = rp.dados || [];
    if (!perfis.length) {
      perfisEstado.outerHTML = vazio("Seja o primeiro da oficina",
        "Cria sua conta, escolhe sua função e aparece aqui pra galera te descobrir.",
        '<a class="btn btn-primario" href="entrar.html">Criar conta</a>');
    } else {
      perfisEstado.remove();
      document.getElementById("perfis").innerHTML = perfis.map(function (p) {
        return '<a class="perfil-card" href="perfil.html?u=' + encodeURIComponent(p.usuario) + '">' +
          prevyaAvatar(p) + "<span><span class=\"nome\">" + esc(p.nome) + "</span>" +
          prevyaSeloFuncao(p.funcao) +
          '<span class="usuario" style="display:block">@' + esc(p.usuario) + "</span>" +
          (p.bio ? '<span class="bio-curta" style="display:block">' + esc(p.bio) + "</span>" : "") +
          "</span></a>";
      }).join("");
    }
  } catch (e) {
    perfisEstado.textContent = "Não deu pra carregar os perfis agora.";
  }
})();
