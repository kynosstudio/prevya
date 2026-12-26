/* PREVYA — núcleo: sessão, REST, chrome (nav rede social), cards. Sem SDK. */
(function () {
  "use strict";
  var CFG = window.PREVYA_SUPABASE || {};
  var CHAVE_SESSAO = "prevya_sessao";

  window.PREVYA_FUNCOES = {
    artista: "Artista", beatmaker: "Beatmaker", produtor: "Produtor",
    engenheiro_mix: "Engenheiro de mix", curioso: "Curioso"
  };

  window.esc = function (v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  /* ---------- sessão ---------- */
  window.prevyaSessao = function () {
    try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO) || "null"); }
    catch (e) { return null; }
  };
  window.prevyaSalvarSessao = function (dados) {
    if (!dados || !dados.access_token) return null;
    var s = {
      access_token: dados.access_token,
      refresh_token: dados.refresh_token || null,
      expires_at: dados.expires_at || (Math.floor(Date.now() / 1000) + (dados.expires_in || 3600)),
      user: dados.user || null
    };
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s));
    return s;
  };
  window.prevyaLimparSessao = function () { localStorage.removeItem(CHAVE_SESSAO); };

  window.prevyaRenovarSessao = async function () {
    var s = window.prevyaSessao();
    if (!s) return null;
    if (s.expires_at && s.expires_at - 60 > Date.now() / 1000) return s;
    if (!s.refresh_token || !window.prevyaConfigOk()) { window.prevyaLimparSessao(); return null; }
    try {
      var r = await fetch(CFG.url + "/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: { apikey: CFG.publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: s.refresh_token })
      });
      if (!r.ok) { window.prevyaLimparSessao(); return null; }
      return window.prevyaSalvarSessao(await r.json());
    } catch (e) { return s; }
  };

  window.prevyaSair = async function () {
    var s = window.prevyaSessao();
    window.prevyaLimparSessao();
    if (s && window.prevyaConfigOk()) {
      try {
        await fetch(CFG.url + "/auth/v1/logout", {
          method: "POST",
          headers: { apikey: CFG.publishableKey, Authorization: "Bearer " + s.access_token }
        });
      } catch (e) { /* sessão local já foi */ }
    }
    location.href = "./";
  };

  /* ---------- REST / Auth ---------- */
  window.prevyaRest = async function (caminho, opcoes) {
    opcoes = opcoes || {};
    if (!window.prevyaConfigOk()) throw new Error("config");
    var s = await window.prevyaRenovarSessao();
    var headers = Object.assign({
      apikey: CFG.publishableKey,
      Authorization: "Bearer " + (s ? s.access_token : CFG.publishableKey),
      "Content-Type": "application/json"
    }, opcoes.headers || {});
    var r = await fetch(CFG.url + caminho, {
      method: opcoes.method || "GET", headers: headers,
      body: opcoes.body == null ? undefined : JSON.stringify(opcoes.body)
    });
    var texto = await r.text();
    var dados = null;
    try { dados = texto ? JSON.parse(texto) : null; } catch (e) { dados = texto; }
    if (!r.ok) {
      var msg = (dados && (dados.message || dados.msg || dados.error_description || dados.hint)) ||
        ("Erro " + r.status);
      var erro = new Error(msg); erro.status = r.status; erro.dados = dados;
      throw erro;
    }
    return { dados: dados, headers: r.headers, status: r.status };
  };

  window.prevyaAuth = async function (caminho, corpo) {
    if (!window.prevyaConfigOk()) throw new Error("config");
    var r = await fetch(CFG.url + "/auth/v1" + caminho, {
      method: "POST",
      headers: { apikey: CFG.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify(corpo)
    });
    var dados = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      throw new Error(dados.msg || dados.message || dados.error_description || ("Erro " + r.status));
    }
    return dados;
  };

  window.prevyaMeuPerfil = async function () {
    var s = await window.prevyaRenovarSessao();
    if (!s || !s.user) return null;
    var r = await window.prevyaRest(
      "/rest/v1/prevya_perfis?user_id=eq." + encodeURIComponent(s.user.id) + "&select=*");
    return (r.dados && r.dados[0]) || null;
  };

  /* Contadores reais do post (RPC security definer); falha vira zero honesto. */
  window.prevyaCarregarContadores = async function (posts) {
    if (!posts || !posts.length || !window.prevyaConfigOk()) return posts;
    await Promise.all(posts.map(async function (post) {
      try {
        var r = await window.prevyaRest("/rest/v1/rpc/prevya_contadores_post", {
          method: "POST", body: { p_post: post.id }
        });
        post._contadores = (r.dados && r.dados[0]) || null;
      } catch (e) { post._contadores = null; }
    }));
    return posts;
  };

  /* ---------- pedaços de tela ---------- */
  window.prevyaAvatar = function (perfil, grande) {
    var nome = (perfil && perfil.nome) || "?";
    if (perfil && perfil.foto_url) {
      return '<img class="avatar' + (grande ? " avatar-grande" : "") + '" src="' +
        esc(perfil.foto_url) + '" alt="Foto de ' + esc(nome) + '" loading="lazy">';
    }
    return '<span class="avatar' + (grande ? " avatar-grande" : "") + '" aria-hidden="true">' +
      esc(nome.trim().charAt(0).toUpperCase() || "?") + "</span>";
  };

  window.prevyaSeloFuncao = function (funcao) {
    var rotulo = window.PREVYA_FUNCOES[funcao];
    return rotulo ? '<span class="selo">' + esc(rotulo) + "</span>" : "";
  };

  window.prevyaQuando = function (iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) +
      " às " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  };

  window.prevyaAvisoDireitos = function () {
    return '<div class="aviso-direitos" role="note">' +
      '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#e6c87a" d="M12 2 1 21h22L12 2zm1 14h-2v2h2v-2zm0-7h-2v5h2V9z"/></svg>' +
      "<span><strong>Atenção aos direitos autorais:</strong> o conteúdo postado na PREVYA " +
      "<strong>não está protegido por registro de direitos autorais</strong> — poste com cuidado. " +
      "A data e hora do post servem como registro de que foi lançado aqui primeiro, " +
      "mas não substituem o registro oficial.</span></div>";
  };

  /* Versão compacta pro feed: visível, sem empurrar os posts pra baixo. */
  window.prevyaAvisoDireitosCompacto = function () {
    return '<details class="aviso-compacto">' +
      "<summary>Direitos autorais: poste com cuidado</summary>" +
      "<p>O conteúdo postado na PREVYA <strong>não está protegido por registro de " +
      "direitos autorais</strong>. A data e hora do post servem como registro de que foi " +
      "lançado aqui primeiro, mas não substituem o registro oficial.</p></details>";
  };

  /* Aviso curto e honesto (ações das próximas etapas, link copiado etc.). */
  window.prevyaToast = function (mensagem) {
    var antigo = document.querySelector(".toast");
    if (antigo) antigo.remove();
    var t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = mensagem;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add("visivel"); });
    setTimeout(function () {
      t.classList.remove("visivel");
      setTimeout(function () { t.remove(); }, 300);
    }, 3400);
  };

  window.prevyaAvisoEtapa = function () {
    window.prevyaToast("Votação, curtidas e comentários chegam na próxima etapa.");
  };

  function tempo(seg) {
    if (!isFinite(seg) || seg < 0) seg = 0;
    var m = Math.floor(seg / 60), s = Math.floor(seg % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  var ICO = {
    coracao: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.9-10-9.3C.4 8.6 2.3 5 5.7 5c2 0 3.4 1.1 4.3 2.4h4C15 6.1 16.4 5 18.3 5c3.4 0 5.3 3.6 3.7 6.7C19.5 16.1 12 21 12 21z" transform="scale(.92) translate(1 0)"/></svg>',
    comentario: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C6.5 3 2 6.9 2 11.7c0 2.7 1.5 5.1 3.8 6.6-.2 1.1-.7 2.4-1.6 3.4 2-.2 3.9-1 5.2-1.9.8.2 1.7.3 2.6.3 5.5 0 10-3.9 10-8.7S17.5 3 12 3z"/></svg>',
    compartilhar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.9 2.1 2.7 10.6c-.9.4-.9 1.7.1 2l4.7 1.5 1.8 5.6c.3.9 1.4 1.1 2 .4l2.6-3 4.9 3.6c.8.6 2 .2 2.2-.8l2.3-16c.2-1.1-.8-2-1.4-1.8zM8.6 13.2l10.7-6.7-8.9 8.4-1.8-1.7z"/></svg>',
    engrenagem: '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6l4.6 10.6 11-3.5 2 11.4 11.4 2-3.5 11L86.1 42 75.5 46.6l3.5 11-11.4 2-2 11.4-11-3.5L50 78.1l-4.6-10.6-11 3.5-2-11.4-11.4-2 3.5-11L13.9 42l10.6-4.6-3.5-11 11.4-2 2-11.4 11 3.5z"/><circle cx="50" cy="42" r="17"/></svg>'
  };

  /* Card de post no padrão feed de rede social:
     cabeça do artista, capa quadrada com play por cima, ações nas posições
     do Instagram (curtir/comentar/compartilhar à esquerda), voto sai/não
     sai em destaque próprio, legenda abaixo. Ações sociais ligam na etapa 3. */
  window.prevyaCardPost = function (post) {
    var autor = post.autor || {};
    var c = post._contadores || {};
    var num = function (v) { return v == null ? "" : String(v); };
    var h = '<article class="post" data-post-id="' + esc(post.id) + '">';
    h += '<div class="post-cabeca">' +
      '<a href="perfil.html?u=' + esc(autor.usuario || "") + '" aria-label="Perfil de ' +
      esc(autor.nome || "autor") + '">' + window.prevyaAvatar(autor) + "</a><div>" +
      '<a class="post-autor" href="perfil.html?u=' + esc(autor.usuario || "") + '">' +
      esc(autor.nome || "Alguém") + "</a>" + window.prevyaSeloFuncao(autor.funcao) +
      '<div class="post-quando">@' + esc(autor.usuario || "") +
      " · Lançado em " + esc(window.prevyaQuando(post.criado_em)) + "</div></div></div>";

    if (post.tipo === "texto") {
      h += '<a class="post-texto" href="post.html?id=' + esc(post.id) + '">' +
        (post.titulo ? "<strong>" + esc(post.titulo) + "</strong>" : "") +
        "<span>" + esc(post.letra || post.descricao || "") + "</span></a>";
    } else {
      h += '<div class="capa-wrap">';
      if (post.capa_url) {
        h += '<img class="post-capa" src="' + esc(post.capa_url) + '" alt="Capa de ' +
          esc(post.titulo || "guia") + '" loading="lazy">';
      } else {
        h += '<div class="capa-vazia" aria-hidden="true">' + ICO.engrenagem + "</div>";
      }
      if (post.audio_url) {
        h += '<div class="player">' +
          '<button type="button" class="play" aria-label="Tocar ' + esc(post.titulo || "áudio") + '">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="icone-play" d="M7 4v16l13-8z"/></svg></button>' +
          '<div class="progresso"><input type="range" min="0" max="100" value="0" step="0.1" aria-label="Progresso do áudio">' +
          '<div class="tempos"><span class="atual">0:00</span><span class="total">0:00</span></div></div>' +
          '<audio preload="metadata" src="' + esc(post.audio_url) + '"></audio></div>';
      }
      h += "</div>";
    }

    h += '<div class="post-acoes">' +
      '<button type="button" class="acao" data-acao="curtir" aria-label="Curtir">' + ICO.coracao +
      '<span>' + num(c.curtidas) + "</span></button>" +
      '<button type="button" class="acao" data-acao="comentar" aria-label="Comentar">' + ICO.comentario +
      '<span>' + num(c.comentarios) + "</span></button>" +
      '<button type="button" class="acao" data-compartilhar="' + esc(post.id) +
      '" aria-label="Compartilhar link do post">' + ICO.compartilhar + "</button>" +
      '<span class="acoes-espaco"></span>' +
      (post.estilo ? '<span class="estilo">' + esc(post.estilo) + "</span>" : "") +
      "</div>";

    h += '<div class="voto" role="group" aria-label="Essa música sai ou não sai?">' +
      '<span class="voto-pergunta">Sai ou não sai?</span>' +
      '<button type="button" class="voto-btn voto-sim" data-acao="votar">Sai' +
      (c.positivos != null ? " · " + c.positivos : "") + "</button>" +
      '<button type="button" class="voto-btn voto-nao" data-acao="votar">Não sai' +
      (c.negativos != null ? " · " + c.negativos : "") + "</button></div>";

    h += '<div class="post-legenda">';
    if (post.titulo && post.tipo !== "texto") {
      h += "<p><strong>" + esc(autor.nome || "") + "</strong> " + esc(post.titulo) + "</p>";
    }
    if (post.descricao && post.tipo !== "texto") {
      h += '<p class="descricao">' + esc(post.descricao) + "</p>";
    }
    if (post.letra && post.tipo !== "texto") {
      h += '<button type="button" class="btn btn-letra" aria-expanded="false">Ver letra</button>' +
        '<div class="letra" hidden>' + esc(post.letra) + "</div>";
    }
    h += "</div></article>";
    return h;
  };

  window.prevyaLigarPlayers = function (raiz) {
    raiz = raiz || document;
    raiz.querySelectorAll(".player").forEach(function (player) {
      if (player.dataset.ligado) return;
      player.dataset.ligado = "1";
      var audio = player.querySelector("audio");
      var botao = player.querySelector(".play");
      var icone = player.querySelector(".icone-play");
      var barra = player.querySelector("input[type=range]");
      var atual = player.querySelector(".atual");
      var total = player.querySelector(".total");
      if (!audio || !botao) return;
      botao.addEventListener("click", function () {
        if (audio.paused) {
          document.querySelectorAll("audio").forEach(function (a) { if (a !== audio) a.pause(); });
          audio.play();
        } else audio.pause();
      });
      audio.addEventListener("play", function () {
        icone.setAttribute("d", "M6 4h4v16H6zM14 4h4v16h-4z");
        botao.setAttribute("aria-label", botao.getAttribute("aria-label").replace(/^Tocar/, "Pausar"));
        player.classList.add("tocando");
      });
      audio.addEventListener("pause", function () {
        icone.setAttribute("d", "M7 4v16l13-8z");
        botao.setAttribute("aria-label", botao.getAttribute("aria-label").replace(/^Pausar/, "Tocar"));
        player.classList.remove("tocando");
      });
      audio.addEventListener("loadedmetadata", function () { total.textContent = tempo(audio.duration); });
      audio.addEventListener("timeupdate", function () {
        atual.textContent = tempo(audio.currentTime);
        if (audio.duration) barra.value = String((audio.currentTime / audio.duration) * 100);
      });
      barra.addEventListener("input", function () {
        if (audio.duration) audio.currentTime = (Number(barra.value) / 100) * audio.duration;
      });
    });
    raiz.querySelectorAll(".btn-letra").forEach(function (botao) {
      if (botao.dataset.ligado) return;
      botao.dataset.ligado = "1";
      botao.addEventListener("click", function () {
        var letra = botao.nextElementSibling;
        var abrir = letra.hidden;
        letra.hidden = !abrir;
        botao.setAttribute("aria-expanded", String(abrir));
        botao.textContent = abrir ? "Esconder letra" : "Ver letra";
      });
    });
    /* Ações sociais: posição pronta, função na etapa 3. Compartilhar já vale. */
    raiz.querySelectorAll("[data-acao]").forEach(function (botao) {
      if (botao.dataset.ligado) return;
      botao.dataset.ligado = "1";
      botao.addEventListener("click", window.prevyaAvisoEtapa);
    });
    raiz.querySelectorAll("[data-compartilhar]").forEach(function (botao) {
      if (botao.dataset.ligado) return;
      botao.dataset.ligado = "1";
      botao.addEventListener("click", async function () {
        var url = new URL("post.html?id=" + botao.dataset.compartilhar, location.href).href;
        try {
          if (navigator.share) { await navigator.share({ title: "PREVYA", url: url }); return; }
          throw new Error("sem share");
        } catch (e) {
          if (e && e.name === "AbortError") return;
          try {
            await navigator.clipboard.writeText(url);
            window.prevyaToast("Link do post copiado.");
          } catch (e2) { window.prevyaToast(url); }
        }
      });
    });
  };

  /* ---------- header / nav inferior / rodapé compartilhados ---------- */
  var NAV = [
    { pagina: "feed", rotulo: "Feed", href: "./",
      icone: '<path d="M12 3l9 8h-3v9h-4v-6H10v6H6v-9H3z"/>' },
    { pagina: "descoberta", rotulo: "Descoberta", href: "descoberta.html",
      icone: '<path d="M15.5 14h-.8l-.3-.3a6.5 6.5 0 1 0-.7.7l.3.3v.8L20 21.5 21.5 20zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/>' },
    { pagina: "postar", rotulo: "Postar", href: "#postar", centro: true,
      icone: '<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/>' },
    { pagina: "notificacoes", rotulo: "Notificações", href: "notificacoes.html",
      icone: '<path d="M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6v-5c0-3.1-1.6-5.6-4.5-6.3V4a2.5 2.5 0 1 0-5 0v.7C6.6 5.4 5 7.9 5 11v5l-2 2v1h18v-1z"/>' },
    { pagina: "perfil", rotulo: "Perfil", href: "entrar.html",
      icone: '<path d="M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5zm0 2c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5z"/>' }
  ];

  function abrirFolhaPostar() {
    var antiga = document.querySelector(".folha-fundo");
    if (antiga) antiga.remove();
    var fundo = document.createElement("div");
    fundo.className = "folha-fundo";
    fundo.innerHTML = '<div class="folha" role="dialog" aria-modal="true" aria-label="Postar na PREVYA">' +
      "<h2>Postar sua guia</h2>" +
      "<p>Postar música e texto chega na <strong>próxima etapa</strong>. " +
      "Guia de música fica 60 dias no ar, texto 30 dias — sempre com data e hora de lançamento.</p>" +
      window.prevyaAvisoDireitos() +
      '<button type="button" class="btn btn-primario folha-fechar">Entendi</button></div>';
    document.body.appendChild(fundo);
    var fechar = function () { fundo.remove(); };
    fundo.addEventListener("click", function (e) { if (e.target === fundo) fechar(); });
    fundo.querySelector(".folha-fechar").addEventListener("click", fechar);
    fundo.querySelector(".folha-fechar").focus();
  }
  window.prevyaAbrirPostar = abrirFolhaPostar;

  window.prevyaMontarChrome = async function (pagina) {
    var topo = document.getElementById("topo");
    var sessao = await window.prevyaRenovarSessao();
    var perfil = null;
    if (sessao && window.prevyaConfigOk()) {
      try { perfil = await window.prevyaMeuPerfil(); } catch (e) { perfil = null; }
    }
    window.prevyaPerfilAtual = perfil;
    var logado = !!sessao;
    var linkPerfil = perfil ? "perfil.html?u=" + encodeURIComponent(perfil.usuario) : "entrar.html";
    if (topo) {
      topo.innerHTML =
        '<a class="marca" href="./" aria-label="PREVYA — início">' +
        '<img src="assets/favicon.svg" alt="">' +
        '<span class="marca-nome">PREV<em>YA</em></span></a>' +
        '<nav class="nav" aria-label="Navegação principal">' +
        NAV.filter(function (i) { return !i.centro; }).map(function (i) {
          var href = i.pagina === "perfil" ? linkPerfil : i.href;
          var rotulo = i.pagina === "perfil" && !logado ? "Entrar" : i.rotulo;
          var ativa = pagina === i.pagina || (i.pagina === "perfil" && pagina === "entrar");
          return '<a href="' + href + '"' + (ativa ? ' class="ativo" aria-current="page"' : "") +
            ">" + rotulo + "</a>";
        }).join("") +
        '<button type="button" class="nav-postar" data-postar>Postar</button>' +
        (logado ? '<button type="button" id="btn-sair">Sair</button>' : "") +
        "</nav>";
      var sair = document.getElementById("btn-sair");
      if (sair) sair.addEventListener("click", window.prevyaSair);
    }
    var baixo = document.getElementById("nav-baixo");
    if (baixo) {
      baixo.innerHTML = NAV.map(function (i) {
        var href = i.pagina === "perfil" ? linkPerfil : i.href;
        var rotulo = i.pagina === "perfil" && !logado ? "Entrar" : i.rotulo;
        var ativa = pagina === i.pagina || (i.pagina === "perfil" && pagina === "entrar");
        return '<a href="' + href + '"' + (i.centro ? ' data-postar class="nav-centro"' :
          (ativa ? ' class="ativo" aria-current="page"' : "")) +
          ' aria-label="' + rotulo + '">' +
          '<span class="nav-icone"><svg viewBox="0 0 24 24" aria-hidden="true">' + i.icone + "</svg></span>" +
          "<span>" + rotulo + "</span></a>";
      }).join("");
    }
    document.querySelectorAll("[data-postar]").forEach(function (el) {
      el.addEventListener("click", function (e) { e.preventDefault(); abrirFolhaPostar(); });
    });
    var rodape = document.getElementById("rodape");
    if (rodape) {
      rodape.innerHTML = window.prevyaAvisoDireitos() +
        "<p>PREVYA · rede social de música da Kynos. Guias e prévias no ar por tempo limitado: " +
        "música 60 dias, texto 30 dias.</p>";
    }
    if (!window.prevyaConfigOk()) {
      var aviso = document.getElementById("aviso-config");
      if (aviso) {
        aviso.hidden = false;
        aviso.textContent = "A PREVYA está em preparação: o banco de dados ainda não foi ligado. " +
          "Cadastro e feed abrem assim que a ligação terminar.";
      }
    }
    return { sessao: sessao, perfil: perfil };
  };
})();
