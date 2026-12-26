/* PREVYA — núcleo: sessão, REST, chrome (trilho/top/nav/lateral),
   cards de post com interações reais. Sem SDK, sem emoji, ícones SVG. */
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

  /* ---------- REST / Auth / Storage ---------- */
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

  /* Upload pro Storage na pasta do dono ({user_id}/arquivo). Devolve URL pública. */
  window.prevyaUpload = async function (bucket, caminho, arquivo) {
    var s = await window.prevyaRenovarSessao();
    if (!s) throw new Error("Entre pra continuar.");
    var r = await fetch(CFG.url + "/storage/v1/object/" + bucket + "/" + caminho, {
      method: "POST",
      headers: {
        apikey: CFG.publishableKey,
        Authorization: "Bearer " + s.access_token,
        "Content-Type": arquivo.type || "application/octet-stream",
        "x-upsert": "true"
      },
      body: arquivo
    });
    if (!r.ok) {
      var d = await r.json().catch(function () { return {}; });
      throw new Error(d.message || d.error || "Não deu pra subir o arquivo agora.");
    }
    return CFG.url + "/storage/v1/object/public/" + bucket + "/" + caminho;
  };

  window.prevyaMeuPerfil = async function () {
    var s = await window.prevyaRenovarSessao();
    if (!s || !s.user) return null;
    var r = await window.prevyaRest(
      "/rest/v1/prevya_perfis?user_id=eq." + encodeURIComponent(s.user.id) + "&select=*");
    return (r.dados && r.dados[0]) || null;
  };

  /* Contagem exata sem baixar linhas (content-range). */
  window.prevyaContar = async function (caminho) {
    try {
      var r = await window.prevyaRest(caminho, { headers: { Prefer: "count=exact", Range: "0-0" } });
      var total = Number((r.headers.get("content-range") || "").split("/")[1]);
      return isFinite(total) ? total : (r.dados || []).length;
    } catch (e) { return 0; }
  };

  /* Contadores reais do post (RPC security definer); falha vira null honesto. */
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

  /* O que EU já fiz nesses posts (curti/votei/salvei) pra pintar estado ativo. */
  window.prevyaCarregarInteracoes = async function (posts) {
    if (!posts || !posts.length) return posts;
    var eu = window.prevyaPerfilAtual;
    posts.forEach(function (p) { p._eu = { curtiu: false, voto: 0, salvou: false }; p._segueAutor = false; });
    if (!eu || !window.prevyaConfigOk()) return posts;
    var seguindo = await window.prevyaIdsSeguindo();
    posts.forEach(function (p) {
      p._segueAutor = !!(p.autor && seguindo.indexOf(p.autor.user_id) !== -1);
    });
    var ids = posts.map(function (p) { return p.id; }).join(",");
    var porId = {};
    posts.forEach(function (p) { porId[p.id] = p; });
    async function buscar(tabela, campo, aplicar) {
      try {
        var r = await window.prevyaRest("/rest/v1/" + tabela + "?user_id=eq." + eu.user_id +
          "&post_id=in.(" + ids + ")&select=post_id" + (campo ? "," + campo : ""));
        (r.dados || []).forEach(function (linha) {
          if (porId[linha.post_id]) aplicar(porId[linha.post_id]._eu, linha);
        });
      } catch (e) { /* tabela ainda não aplicada ou rede: estado neutro */ }
    }
    await Promise.all([
      buscar("prevya_curtidas", "", function (eu2) { eu2.curtiu = true; }),
      buscar("prevya_votos", "voto", function (eu2, l) { eu2.voto = l.voto; }),
      buscar("prevya_salvos", "", function (eu2) { eu2.salvou = true; })
    ]);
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

  window.prevyaTempoRelativo = function (iso) {
    var seg = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (seg < 60) return "agora";
    if (seg < 3600) return "há " + Math.floor(seg / 60) + " min";
    if (seg < 86400) return "há " + Math.floor(seg / 3600) + " h";
    var dias = Math.floor(seg / 86400);
    return dias === 1 ? "há 1 dia" : "há " + dias + " dias";
  };

  window.prevyaTempoRestante = function (post) {
    var ms = new Date(post.expira_em).getTime() - Date.now();
    if (!(ms > 0)) return "expirado";
    var dias = Math.ceil(ms / 86400000);
    if (dias > 1) return "restam " + dias + " dias";
    var horas = Math.ceil(ms / 3600000);
    return horas > 1 ? "restam " + horas + " h" : "última hora no ar";
  };

  /* Aviso completo: SÓ na tela de postar. Rodapé leva a versão de uma linha. */
  window.prevyaAvisoDireitos = function () {
    return '<div class="aviso-direitos" role="note">' +
      '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#e6c87a" d="M12 2 1 21h22L12 2zm1 14h-2v2h2v-2zm0-7h-2v5h2V9z"/></svg>' +
      "<span><strong>Atenção aos direitos autorais:</strong> o conteúdo postado na PREVYA " +
      "<strong>não está protegido por registro de direitos autorais</strong> — poste com cuidado. " +
      "A data e hora do post servem como registro de que foi lançado aqui primeiro, " +
      "mas não substituem o registro oficial.</span></div>";
  };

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

  /* Folha genérica (menu, confirmação, listas). */
  window.prevyaFolha = function (titulo, corpoHtml) {
    var antiga = document.querySelector(".folha-fundo");
    if (antiga) antiga.remove();
    var fundo = document.createElement("div");
    fundo.className = "folha-fundo";
    fundo.innerHTML = '<div class="folha" role="dialog" aria-modal="true" aria-label="' +
      esc(titulo) + '"><div class="folha-topo"><h2>' + esc(titulo) + "</h2>" +
      '<button type="button" class="folha-x" aria-label="Fechar">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>' +
      "</button></div>" + corpoHtml + "</div>";
    document.body.appendChild(fundo);
    var fechar = function () { fundo.remove(); document.removeEventListener("keydown", tecla); };
    var tecla = function (e) { if (e.key === "Escape") fechar(); };
    document.addEventListener("keydown", tecla);
    fundo.addEventListener("click", function (e) { if (e.target === fundo) fechar(); });
    fundo.querySelector(".folha-x").addEventListener("click", fechar);
    return { fundo: fundo, fechar: fechar };
  };

  /* Deslogado tentou agir: convida a entrar sem perder o contexto. */
  window.prevyaConvidarEntrar = function (acao) {
    var f = window.prevyaFolha("Entra pra " + acao,
      "<p>Com conta grátis você posta guia, vota sai/não sai, comenta e segue quem tá construindo música.</p>" +
      '<a class="btn btn-primario folha-btn" href="entrar.html">Criar conta grátis</a>' +
      '<a class="btn folha-btn" href="entrar.html?modo=login">Já tenho conta</a>');
    return f;
  };
  window.prevyaExigeLogin = function (acao) {
    if (window.prevyaPerfilAtual) return true;
    if (!window.prevyaSessao()) { window.prevyaConvidarEntrar(acao); return false; }
    window.prevyaToast("Sua sessão caiu. Entra de novo pra continuar.");
    return false;
  };

  var ICO = window.PREVYA_ICO = {
    coracao: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
    comentario: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 14H6l-2 2V4h16v12z"/></svg>',
    compartilhar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.9 2.1 2.7 10.6c-.9.4-.9 1.7.1 2l4.7 1.5 1.8 5.6c.3.9 1.4 1.1 2 .4l2.6-3 4.9 3.6c.8.6 2 .2 2.2-.8l2.3-16c.2-1.1-.8-2-1.4-1.8zM8.6 13.2l10.7-6.7-8.9 8.4-1.8-1.7z"/></svg>',
    salvar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3H7a2 2 0 0 0-2 2v16l7-3 7 3V5a2 2 0 0 0-2-2zm0 15-5-2.2L7 18V5h10v13z"/></svg>',
    pontos: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm8 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm8 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"/></svg>',
    engrenagem: '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6l4.6 10.6 11-3.5 2 11.4 11.4 2-3.5 11L86.1 42 75.5 46.6l3.5 11-11.4 2-2 11.4-11-3.5L50 78.1l-4.6-10.6-11 3.5-2-11.4-11.4-2 3.5-11L13.9 42l10.6-4.6-3.5-11 11.4-2 2-11.4 11 3.5z"/><circle cx="50" cy="42" r="17"/></svg>',
    olho: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5C7 4.5 2.7 7.6 1 12c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5c-1.7-4.4-6-7.5-11-7.5zm0 12.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>',
    olhoFechado: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7a5 5 0 0 1 5 5c0 .65-.13 1.26-.36 1.83l2.36 2.36A11.9 11.9 0 0 0 23 12c-1.7-4.4-6-7.5-11-7.5-1.4 0-2.74.25-3.98.72l2.36 2.36C10.74 7.13 11.35 7 12 7zM2.73 3.27 1.32 4.68C3.02 6.14 4.4 7.88 5.36 9.83A13.7 13.7 0 0 0 1 12c1.7 4.4 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.83l2.34 2.34 1.41-1.41L2.73 3.27zM12 17a5 5 0 0 1-5-5c0-.55.1-1.08.27-1.58l3.15 3.15A3 3 0 0 0 12 15c.37 0 .72-.07 1.05-.19l1.6 1.6c-.78.38-1.67.59-2.65.59z"/></svg>'
  };

  function tempo(seg) {
    if (!isFinite(seg) || seg < 0) seg = 0;
    var m = Math.floor(seg / 60), s = Math.floor(seg % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  /* ---------- botão seguir (perfil, sugestões, descoberta) ---------- */
  window.prevyaBotaoSeguir = function (perfil, seguindo, classeExtra) {
    return '<button type="button" class="btn-seguir' + (seguindo ? " seguindo" : "") +
      (classeExtra ? " " + classeExtra : "") + '" data-seguir="' + esc(perfil.user_id) +
      '" aria-pressed="' + String(!!seguindo) + '">' + (seguindo ? "Seguindo" : "Seguir") + "</button>";
  };

  /* IDs de quem eu sigo (cache da página). */
  window.prevyaIdsSeguindo = async function () {
    if (window._prevyaSeguindo) return window._prevyaSeguindo;
    var eu = window.prevyaPerfilAtual;
    if (!eu || !window.prevyaConfigOk()) return [];
    try {
      var r = await window.prevyaRest("/rest/v1/prevya_seguidores?seguidor_id=eq." +
        eu.user_id + "&select=seguido_id&limit=1000");
      window._prevyaSeguindo = (r.dados || []).map(function (l) { return l.seguido_id; });
    } catch (e) { window._prevyaSeguindo = []; }
    return window._prevyaSeguindo;
  };

  async function alternarSeguir(botao) {
    if (!window.prevyaExigeLogin("seguir")) return;
    var alvo = botao.dataset.seguir;
    var seguindo = botao.getAttribute("aria-pressed") === "true";
    botao.disabled = true;
    try {
      if (seguindo) {
        await window.prevyaRest("/rest/v1/prevya_seguidores?seguidor_id=eq." +
          window.prevyaPerfilAtual.user_id + "&seguido_id=eq." + alvo,
          { method: "DELETE", headers: { Prefer: "return=minimal" } });
      } else {
        await window.prevyaRest("/rest/v1/prevya_seguidores", {
          method: "POST", headers: { Prefer: "return=minimal" },
          body: { seguidor_id: window.prevyaPerfilAtual.user_id, seguido_id: alvo }
        });
      }
      var novo = !seguindo;
      document.querySelectorAll('[data-seguir="' + alvo + '"]').forEach(function (b) {
        b.setAttribute("aria-pressed", String(novo));
        b.classList.toggle("seguindo", novo);
        b.textContent = novo ? "Seguindo" : "Seguir";
      });
      var lista = window._prevyaSeguindo || [];
      window._prevyaSeguindo = novo ? lista.concat([alvo])
        : lista.filter(function (id) { return id !== alvo; });
      document.dispatchEvent(new CustomEvent("prevya-seguir", {
        detail: { user_id: alvo, seguindo: novo }
      }));
    } catch (e) {
      window.prevyaToast("Não deu pra " + (seguindo ? "deixar de seguir" : "seguir") + " agora.");
    } finally { botao.disabled = false; }
  }

  /* Linha de pessoa com botão seguir (sugestões/descoberta/listas). */
  window.prevyaLinhaPessoa = function (perfil, seguindo, subtitulo) {
    var eu = window.prevyaPerfilAtual;
    var souEu = eu && eu.user_id === perfil.user_id;
    return '<div class="pessoa">' +
      '<a class="pessoa-link" href="perfil.html?u=' + esc(perfil.usuario) + '">' +
      window.prevyaAvatar(perfil) +
      '<span class="pessoa-texto"><span class="pessoa-nome">' + esc(perfil.nome) +
      window.prevyaSeloFuncao(perfil.funcao) + "</span>" +
      '<span class="pessoa-sub">' + esc(subtitulo || ("@" + perfil.usuario)) + "</span></span></a>" +
      (souEu ? '<span class="pessoa-voce">Você</span>'
             : window.prevyaBotaoSeguir(perfil, seguindo)) + "</div>";
  };

  /* Sugestões: perfis reais, fora eu e quem já sigo. */
  window.prevyaCarregarSugestoes = async function (caixa, limite) {
    if (!caixa) return;
    if (!window.prevyaConfigOk()) {
      caixa.innerHTML = '<p class="lateral-vazio">Perfis aparecem aqui quando o banco ligar.</p>';
      return;
    }
    try {
      var seguindo = await window.prevyaIdsSeguindo();
      var eu = window.prevyaPerfilAtual;
      var r = await window.prevyaRest(
        "/rest/v1/prevya_perfis?select=user_id,nome,usuario,funcao,foto_url" +
        "&order=criado_em.desc&limit=40");
      var lista = (r.dados || []).filter(function (p) {
        return (!eu || p.user_id !== eu.user_id) && seguindo.indexOf(p.user_id) === -1;
      }).slice(0, limite || 5);
      caixa.innerHTML = lista.length
        ? lista.map(function (p) { return window.prevyaLinhaPessoa(p, false); }).join("")
        : '<p class="lateral-vazio">' + (eu
            ? "Ninguém novo por aqui ainda. Quando chegar gente, aparece nesta lista."
            : "Seja o primeiro da oficina: cria sua conta e aparece aqui.") + "</p>";
    } catch (e) {
      caixa.innerHTML = '<p class="lateral-vazio">Não deu pra carregar sugestões agora.</p>';
    }
  };

  /* ---------- tile de grade (perfil/descoberta/salvos) ---------- */
  window.prevyaTilePost = function (post) {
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
  };

  /* ---------- card de post (Instagram: cabeça, capa+play, ações, voto) ---------- */
  window.prevyaCardPost = function (post, opcoes) {
    opcoes = opcoes || {};
    var autor = post.autor || {};
    var c = post._contadores || {};
    var eu = post._eu || { curtiu: false, voto: 0, salvou: false };
    var meuPerfil = window.prevyaPerfilAtual;
    var souAutor = meuPerfil && post.autor_id === meuPerfil.user_id;
    var num = function (v) { return v == null ? "" : String(v); };
    var h = '<article class="post" data-post-id="' + esc(post.id) + '">';
    h += '<div class="post-cabeca">' +
      '<a href="perfil.html?u=' + esc(autor.usuario || "") + '" aria-label="Perfil de ' +
      esc(autor.nome || "autor") + '">' + window.prevyaAvatar(autor) + "</a>" +
      '<div class="post-cabeca-texto">' +
      '<a class="post-autor" href="perfil.html?u=' + esc(autor.usuario || "") + '">' +
      esc(autor.nome || "Alguém") + "</a>" + window.prevyaSeloFuncao(autor.funcao) +
      '<div class="post-quando">@' + esc(autor.usuario || "") + " · " +
      '<time datetime="' + esc(post.criado_em) + '" title="Lançado em ' +
      esc(window.prevyaQuando(post.criado_em)) + '">' +
      esc(window.prevyaTempoRelativo(post.criado_em)) + "</time> · " +
      esc(window.prevyaTempoRestante(post)) + "</div></div>" +
      (souAutor
        ? '<button type="button" class="post-menu" data-menu-post="' + esc(post.id) +
          '" aria-label="Opções do seu post">' + ICO.pontos + "</button>"
        : (autor.user_id && !post._segueAutor
            ? window.prevyaBotaoSeguir(autor, false, "btn-seguir-compacto") : "")) +
      "</div>";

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
          '<div class="tempos"><span class="atual">0:00</span><span class="total">' +
          (post.duracao_seg ? tempo(post.duracao_seg) : "0:00") + "</span></div></div>" +
          '<audio preload="metadata" src="' + esc(post.audio_url) + '"></audio></div>';
      }
      h += "</div>";
    }

    h += '<div class="post-acoes">' +
      '<button type="button" class="acao acao-curtir' + (eu.curtiu ? " ativa" : "") +
      '" data-acao="curtir" aria-pressed="' + String(!!eu.curtiu) + '" aria-label="Curtir">' +
      ICO.coracao + '<span class="cont-curtidas">' + num(c.curtidas) + "</span></button>" +
      '<button type="button" class="acao" data-acao="comentar" aria-expanded="' +
      String(!!opcoes.comentariosAbertos) + '" aria-label="Comentários">' + ICO.comentario +
      '<span class="cont-comentarios">' + num(c.comentarios) + "</span></button>" +
      '<button type="button" class="acao" data-compartilhar="' + esc(post.id) +
      '" aria-label="Compartilhar link do post">' + ICO.compartilhar + "</button>" +
      '<span class="acoes-espaco"></span>' +
      (post.estilo ? '<span class="estilo">' + esc(post.estilo) + "</span>" : "") +
      '<button type="button" class="acao acao-salvar' + (eu.salvou ? " ativa" : "") +
      '" data-acao="salvar" aria-pressed="' + String(!!eu.salvou) +
      '" aria-label="Salvar post">' + ICO.salvar + "</button>" +
      "</div>";

    h += '<div class="voto" role="group" aria-label="Essa música sai ou não sai?">' +
      '<span class="voto-pergunta">Sai ou não sai?</span>' +
      '<button type="button" class="voto-btn voto-sim' + (eu.voto === 1 ? " ativa" : "") +
      '" data-voto="1" aria-pressed="' + String(eu.voto === 1) + '">Sai' +
      (c.positivos != null ? ' · <span class="cont-sim">' + c.positivos + "</span>" : "") + "</button>" +
      '<button type="button" class="voto-btn voto-nao' + (eu.voto === -1 ? " ativa" : "") +
      '" data-voto="-1" aria-pressed="' + String(eu.voto === -1) + '">Não sai' +
      (c.negativos != null ? ' · <span class="cont-nao">' + c.negativos + "</span>" : "") + "</button></div>";

    h += '<div class="post-legenda">';
    if (post.tipo !== "texto" && (post.titulo || post.descricao)) {
      h += "<p><strong>" + esc(autor.nome || "") + "</strong> " +
        esc(post.titulo || "") +
        (post.descricao ? ' <span class="descricao">' + esc(post.descricao) + "</span>" : "") + "</p>";
    }
    h += '<p class="post-data">Lançado em ' + esc(window.prevyaQuando(post.criado_em)) +
      (post.editado_em ? " · editado" : "") + "</p>";
    if (post.letra && post.tipo !== "texto") {
      h += '<button type="button" class="btn btn-letra" aria-expanded="false">Ver letra</button>' +
        '<div class="letra" hidden>' + esc(post.letra) + "</div>";
    }
    h += "</div>";

    h += '<section class="comentarios" ' + (opcoes.comentariosAbertos ? "" : "hidden") +
      ' aria-label="Comentários"><div class="comentarios-lista">' +
      '<p class="estado comentarios-estado">Carregando comentários…</p></div>' +
      '<form class="comentario-form">' +
      (meuPerfil ? window.prevyaAvatar(meuPerfil) : "") +
      '<input type="text" maxlength="280" placeholder="Comenta aí (até 280)…" ' +
      'aria-label="Escrever comentário" autocomplete="off">' +
      '<button type="submit" class="btn btn-primario comentario-enviar">Enviar</button>' +
      "</form></section>";
    h += "</article>";
    return h;
  };

  function ajustarContagem(card, classe, delta) {
    var el = card.querySelector("." + classe);
    if (!el || el.textContent === "") return;
    el.textContent = String(Math.max(0, Number(el.textContent) + delta));
  }

  /* ---------- comentários ---------- */
  function htmlComentario(comentario) {
    var autor = comentario.autor || {};
    var eu = window.prevyaPerfilAtual;
    var meu = eu && comentario.autor_id === eu.user_id;
    return '<div class="comentario" data-comentario-id="' + esc(comentario.id) + '">' +
      '<a href="perfil.html?u=' + esc(autor.usuario || "") + '" aria-label="Perfil de ' +
      esc(autor.nome || "autor") + '">' + window.prevyaAvatar(autor) + "</a>" +
      '<div class="comentario-corpo"><p><a class="comentario-autor" href="perfil.html?u=' +
      esc(autor.usuario || "") + '">' + esc(autor.nome || "Alguém") + "</a>" +
      window.prevyaSeloFuncao(autor.funcao) +
      ' <span class="comentario-quando">' + esc(window.prevyaTempoRelativo(comentario.criado_em)) +
      "</span></p><p class=\"comentario-texto\">" + esc(comentario.texto) + "</p></div>" +
      (meu ? '<button type="button" class="comentario-apagar" data-apagar-comentario="' +
        esc(comentario.id) + '" aria-label="Apagar meu comentário">' + ICO.pontos + "</button>" : "") +
      "</div>";
  }

  async function carregarComentarios(card) {
    var lista = card.querySelector(".comentarios-lista");
    if (!lista || lista.dataset.carregado) return;
    lista.dataset.carregado = "1";
    try {
      var r = await window.prevyaRest("/rest/v1/prevya_comentarios?post_id=eq." +
        card.dataset.postId + "&status=eq.visivel" +
        "&select=*,autor:prevya_perfis!prevya_comentarios_autor_id_fkey(nome,usuario,funcao,foto_url)" +
        "&order=criado_em.asc&limit=200");
      var itens = r.dados || [];
      lista.innerHTML = itens.length ? itens.map(htmlComentario).join("")
        : '<p class="estado">Nenhum comentário ainda. Manda o primeiro.</p>';
    } catch (e) {
      lista.dataset.carregado = "";
      lista.innerHTML = '<p class="estado">Não deu pra carregar os comentários agora.</p>';
    }
  }

  /* ---------- ligar players + interações de um card/caixa ---------- */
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
    /* comentários já abertos (post.html) carregam na hora */
    raiz.querySelectorAll(".post").forEach(function (card) {
      var secao = card.querySelector(".comentarios");
      if (secao && !secao.hidden) carregarComentarios(card);
    });
  };

  /* Delegação global: curtir/votar/salvar/comentar/compartilhar/seguir/menu.
     Vale pra card novo que entra na rolagem sem religar tudo. */
  document.addEventListener("click", async function (e) {
    var seguir = e.target.closest("[data-seguir]");
    if (seguir) { alternarSeguir(seguir); return; }

    var compartilhar = e.target.closest("[data-compartilhar]");
    if (compartilhar) {
      var url = new URL("post.html?id=" + compartilhar.dataset.compartilhar, location.href).href;
      try {
        if (navigator.share) { await navigator.share({ title: "PREVYA", url: url }); return; }
        throw new Error("sem share");
      } catch (err) {
        if (err && err.name === "AbortError") return;
        try {
          await navigator.clipboard.writeText(url);
          window.prevyaToast("Link do post copiado.");
        } catch (e2) { window.prevyaToast(url); }
      }
      return;
    }

    var apagarComentario = e.target.closest("[data-apagar-comentario]");
    if (apagarComentario) {
      var cardC = apagarComentario.closest(".post");
      var f = window.prevyaFolha("Apagar comentário?",
        "<p>Seu comentário sai do post na hora.</p>" +
        '<button type="button" class="btn btn-perigo folha-btn" id="confirmar-apagar-comentario">Apagar</button>' +
        '<button type="button" class="btn folha-btn" id="cancelar-folha">Cancelar</button>');
      f.fundo.querySelector("#cancelar-folha").addEventListener("click", f.fechar);
      f.fundo.querySelector("#confirmar-apagar-comentario").addEventListener("click", async function () {
        try {
          await window.prevyaRest("/rest/v1/prevya_comentarios?id=eq." +
            apagarComentario.dataset.apagarComentario,
            { method: "DELETE", headers: { Prefer: "return=minimal" } });
          apagarComentario.closest(".comentario").remove();
          if (cardC) ajustarContagem(cardC, "cont-comentarios", -1);
          f.fechar();
          window.prevyaToast("Comentário apagado.");
        } catch (err) { window.prevyaToast("Não deu pra apagar agora."); }
      });
      return;
    }

    var menuPost = e.target.closest("[data-menu-post]");
    if (menuPost) {
      var postId = menuPost.dataset.menuPost;
      var cardM = menuPost.closest(".post");
      var fm = window.prevyaFolha("Seu post",
        '<a class="btn folha-btn" href="postar.html?editar=' + esc(postId) + '">Editar post</a>' +
        '<button type="button" class="btn btn-perigo folha-btn" id="apagar-post">Apagar post</button>' +
        '<button type="button" class="btn folha-btn" id="cancelar-folha">Cancelar</button>');
      fm.fundo.querySelector("#cancelar-folha").addEventListener("click", fm.fechar);
      fm.fundo.querySelector("#apagar-post").addEventListener("click", async function () {
        this.disabled = true;
        try {
          await window.prevyaRest("/rest/v1/prevya_posts?id=eq." + postId,
            { method: "DELETE", headers: { Prefer: "return=minimal" } });
          fm.fechar();
          window.prevyaToast("Post apagado.");
          if (cardM && /post\.html/.test(location.pathname)) location.href = "./";
          else if (cardM) cardM.remove();
        } catch (err) {
          this.disabled = false;
          window.prevyaToast("Não deu pra apagar agora.");
        }
      });
      return;
    }

    var votoBtn = e.target.closest("[data-voto]");
    if (votoBtn) {
      if (!window.prevyaExigeLogin("votar")) return;
      var cardV = votoBtn.closest(".post");
      var novoVoto = Number(votoBtn.dataset.voto);
      var sim = cardV.querySelector(".voto-sim"), nao = cardV.querySelector(".voto-nao");
      var atualVoto = sim.getAttribute("aria-pressed") === "true" ? 1
        : (nao.getAttribute("aria-pressed") === "true" ? -1 : 0);
      votoBtn.disabled = true;
      try {
        if (atualVoto === novoVoto) {
          await window.prevyaRest("/rest/v1/prevya_votos?post_id=eq." + cardV.dataset.postId +
            "&user_id=eq." + window.prevyaPerfilAtual.user_id,
            { method: "DELETE", headers: { Prefer: "return=minimal" } });
          ajustarContagem(cardV, novoVoto === 1 ? "cont-sim" : "cont-nao", -1);
          novoVoto = 0;
        } else if (atualVoto === 0) {
          await window.prevyaRest("/rest/v1/prevya_votos", {
            method: "POST", headers: { Prefer: "return=minimal" },
            body: { post_id: cardV.dataset.postId, user_id: window.prevyaPerfilAtual.user_id, voto: novoVoto }
          });
          ajustarContagem(cardV, novoVoto === 1 ? "cont-sim" : "cont-nao", 1);
        } else {
          await window.prevyaRest("/rest/v1/prevya_votos?post_id=eq." + cardV.dataset.postId +
            "&user_id=eq." + window.prevyaPerfilAtual.user_id,
            { method: "PATCH", headers: { Prefer: "return=minimal" }, body: { voto: novoVoto } });
          ajustarContagem(cardV, atualVoto === 1 ? "cont-sim" : "cont-nao", -1);
          ajustarContagem(cardV, novoVoto === 1 ? "cont-sim" : "cont-nao", 1);
        }
        sim.setAttribute("aria-pressed", String(novoVoto === 1));
        nao.setAttribute("aria-pressed", String(novoVoto === -1));
        sim.classList.toggle("ativa", novoVoto === 1);
        nao.classList.toggle("ativa", novoVoto === -1);
      } catch (err) { window.prevyaToast("Não deu pra votar agora."); }
      votoBtn.disabled = false;
      return;
    }

    var acao = e.target.closest("[data-acao]");
    if (!acao) return;
    var card = acao.closest(".post");
    if (!card) return;
    var tipo = acao.dataset.acao;

    if (tipo === "comentar") {
      var secao = card.querySelector(".comentarios");
      var abrir = secao.hidden;
      secao.hidden = !abrir;
      acao.setAttribute("aria-expanded", String(abrir));
      if (abrir) {
        carregarComentarios(card);
        var campo = secao.querySelector("input");
        if (campo && window.innerWidth > 720) campo.focus();
      }
      return;
    }
    if (tipo === "curtir" || tipo === "salvar") {
      if (!window.prevyaExigeLogin(tipo === "curtir" ? "curtir" : "salvar")) return;
      var ativo = acao.getAttribute("aria-pressed") === "true";
      var tabela = tipo === "curtir" ? "prevya_curtidas" : "prevya_salvos";
      acao.disabled = true;
      try {
        if (ativo) {
          await window.prevyaRest("/rest/v1/" + tabela + "?post_id=eq." + card.dataset.postId +
            "&user_id=eq." + window.prevyaPerfilAtual.user_id,
            { method: "DELETE", headers: { Prefer: "return=minimal" } });
        } else {
          await window.prevyaRest("/rest/v1/" + tabela, {
            method: "POST", headers: { Prefer: "return=minimal" },
            body: { post_id: card.dataset.postId, user_id: window.prevyaPerfilAtual.user_id }
          });
        }
        acao.setAttribute("aria-pressed", String(!ativo));
        acao.classList.toggle("ativa", !ativo);
        if (tipo === "curtir") ajustarContagem(card, "cont-curtidas", ativo ? -1 : 1);
        else window.prevyaToast(ativo ? "Removido dos salvos." : "Salvo no seu perfil.");
      } catch (err) {
        window.prevyaToast(tipo === "salvar"
          ? "Salvar ainda não ligou no banco. Tenta de novo já já."
          : "Não deu pra curtir agora.");
      }
      acao.disabled = false;
    }
  });

  /* Enviar comentário (delegação de submit). */
  document.addEventListener("submit", async function (e) {
    var form = e.target.closest(".comentario-form");
    if (!form) return;
    e.preventDefault();
    if (!window.prevyaExigeLogin("comentar")) return;
    var card = form.closest(".post");
    var campo = form.querySelector("input");
    var texto = campo.value.trim();
    if (!texto) return;
    var btn = form.querySelector(".comentario-enviar");
    btn.disabled = true;
    try {
      var r = await window.prevyaRest("/rest/v1/prevya_comentarios", {
        method: "POST", headers: { Prefer: "return=representation" },
        body: { post_id: card.dataset.postId, autor_id: window.prevyaPerfilAtual.user_id, texto: texto }
      });
      var criado = (r.dados && r.dados[0]) || {};
      criado.autor = window.prevyaPerfilAtual;
      var lista = card.querySelector(".comentarios-lista");
      var vazio = lista.querySelector(".estado");
      if (vazio) vazio.remove();
      lista.insertAdjacentHTML("beforeend", htmlComentario(criado));
      campo.value = "";
      ajustarContagem(card, "cont-comentarios", 1);
    } catch (err) { window.prevyaToast("Não deu pra comentar agora."); }
    btn.disabled = false;
  });

  /* Olhinho mostrar/ocultar senha. */
  window.prevyaLigarOlhinhos = function () {
    document.querySelectorAll("[data-olho]").forEach(function (botao) {
      if (botao.dataset.ligado) return;
      botao.dataset.ligado = "1";
      var campo = document.getElementById(botao.dataset.olho);
      if (!campo) return;
      botao.innerHTML = ICO.olho;
      botao.addEventListener("click", function () {
        var mostrar = campo.type === "password";
        campo.type = mostrar ? "text" : "password";
        botao.innerHTML = mostrar ? ICO.olhoFechado : ICO.olho;
        botao.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
        botao.setAttribute("aria-pressed", String(mostrar));
        campo.focus();
      });
    });
  };

  /* ---------- chrome: trilho desktop, topo celular, nav inferior, lateral ---------- */
  var NAV = [
    { pagina: "feed", rotulo: "Feed", href: "./",
      icone: '<path d="M12 3l9 8h-3v9h-4v-6H10v6H6v-9H3z"/>' },
    { pagina: "descoberta", rotulo: "Descoberta", href: "descoberta.html",
      icone: '<path d="M15.5 14h-.8l-.3-.3a6.5 6.5 0 1 0-.7.7l.3.3v.8L20 21.5 21.5 20zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/>' },
    { pagina: "postar", rotulo: "Postar", href: "postar.html", centro: true,
      icone: '<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/>' },
    { pagina: "notificacoes", rotulo: "Notificações", href: "notificacoes.html", badge: true,
      icone: '<path d="M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6v-5c0-3.1-1.6-5.6-4.5-6.3V4a2.5 2.5 0 1 0-5 0v.7C6.6 5.4 5 7.9 5 11v5l-2 2v1h18v-1z"/>' },
    { pagina: "perfil", rotulo: "Perfil", href: "entrar.html",
      icone: '<path d="M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5zm0 2c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5z"/>' }
  ];
  var ICO_MENU = '<path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/>';

  function abrirMenu(logado, perfil) {
    var corpo = "";
    if (logado && perfil) {
      corpo += '<a class="btn folha-btn" href="perfil.html?u=' + esc(perfil.usuario) + '">Meu perfil</a>' +
        '<a class="btn folha-btn" href="editar-perfil.html">Editar perfil</a>' +
        '<a class="btn folha-btn" href="postar.html">Postar guia ou texto</a>';
    } else {
      corpo += '<a class="btn btn-primario folha-btn" href="entrar.html">Criar conta grátis</a>' +
        '<a class="btn folha-btn" href="entrar.html?modo=login">Entrar</a>';
    }
    corpo += '<div class="folha-regras"><h3>Regras da casa</h3>' +
      "<p>Guia de música fica <strong>60 dias</strong> no ar; post escrito, <strong>30 dias</strong>. " +
      "Todo post mostra data e hora de lançamento.</p>" +
      "<p>O conteúdo postado <strong>não está protegido por registro de direitos autorais</strong> — " +
      "poste com cuidado. A data/hora não substitui o registro oficial.</p>" +
      "<p>Sem conversa privada: a PREVYA é feed de música, voto sai/não sai e comentário curto. " +
      "Respeita a galera; spam e abuso saem do ar.</p></div>";
    if (logado) {
      corpo += '<button type="button" class="btn folha-btn" id="menu-sair">Sair da conta</button>';
    }
    var f = window.prevyaFolha("PREVYA", corpo);
    var sair = f.fundo.querySelector("#menu-sair");
    if (sair) sair.addEventListener("click", window.prevyaSair);
  }

  window.prevyaMontarChrome = async function (pagina) {
    var sessao = await window.prevyaRenovarSessao();
    var perfil = null;
    if (sessao && window.prevyaConfigOk()) {
      try { perfil = await window.prevyaMeuPerfil(); } catch (e) { perfil = null; }
    }
    window.prevyaPerfilAtual = perfil;
    var logado = !!sessao;
    var linkPerfil = perfil ? "perfil.html?u=" + encodeURIComponent(perfil.usuario) : "entrar.html";
    var badgeHtml = '<span class="badge" data-badge hidden></span>';

    function itemNav(i, classe) {
      var href = i.pagina === "perfil" ? linkPerfil : i.href;
      var rotulo = i.pagina === "perfil" && !logado ? "Entrar" : i.rotulo;
      var ativa = pagina === i.pagina || (i.pagina === "perfil" && pagina === "entrar");
      var miolo;
      if (i.pagina === "perfil" && perfil) {
        miolo = '<span class="nav-icone nav-avatar">' + window.prevyaAvatar(perfil) + "</span>";
      } else {
        miolo = '<span class="nav-icone"><svg viewBox="0 0 24 24" aria-hidden="true">' +
          i.icone + "</svg>" + (i.badge ? badgeHtml : "") + "</span>";
      }
      return '<a href="' + href + '" class="' + classe + (ativa ? " ativo" : "") +
        (i.centro ? " nav-centro" : "") + '"' +
        (ativa ? ' aria-current="page"' : "") + ' aria-label="' + rotulo + '">' +
        miolo + '<span class="nav-rotulo">' + rotulo + "</span></a>";
    }

    var trilho = document.getElementById("trilho");
    if (trilho) {
      trilho.innerHTML =
        '<a class="trilho-logo" href="./" aria-label="PREVYA — início">' +
        '<img src="assets/favicon.svg" alt=""></a>' +
        '<nav class="trilho-nav" aria-label="Navegação principal">' +
        NAV.map(function (i) { return itemNav(i, "trilho-item"); }).join("") + "</nav>" +
        '<button type="button" class="trilho-item trilho-menu" data-menu aria-label="Menu">' +
        '<span class="nav-icone"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICO_MENU +
        '</svg></span><span class="nav-rotulo">Menu</span></button>';
    }

    var topo = document.getElementById("topo");
    if (topo && pagina === "perfil") {
      topo.innerHTML =
        '<a class="topo-icone" href="postar.html" aria-label="Postar guia ou texto">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg></a>' +
        '<span class="topo-espaco"></span>' +
        '<button type="button" class="topo-icone" data-menu aria-label="Menu">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICO_MENU + "</svg></button>";
    } else if (topo) {
      topo.innerHTML =
        '<a class="marca" href="./" aria-label="PREVYA — início">' +
        '<img src="assets/favicon.svg" alt="">' +
        '<span class="marca-nome">PREV<em>YA</em></span></a>' +
        '<span class="topo-espaco"></span>' +
        '<button type="button" class="topo-icone" data-menu aria-label="Menu">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICO_MENU + "</svg></button>" +
        '<a class="topo-icone' + (pagina === "notificacoes" ? " ativo" : "") +
        '" href="notificacoes.html" aria-label="Notificações">' +
        '<span class="nav-icone"><svg viewBox="0 0 24 24" aria-hidden="true">' +
        NAV[3].icone + "</svg>" + badgeHtml + "</span></a>";
    }

    var baixo = document.getElementById("nav-baixo");
    if (baixo) {
      baixo.innerHTML = NAV.map(function (i) { return itemNav(i, "baixo-item"); }).join("");
    }

    document.querySelectorAll("[data-menu]").forEach(function (el) {
      el.addEventListener("click", function () { abrirMenu(logado, perfil); });
    });

    /* Coluna direita (desktop): eu + sugestões. */
    var lateral = document.getElementById("lateral");
    if (lateral) {
      var euHtml;
      if (perfil) {
        euHtml = '<a class="lateral-eu" href="' + linkPerfil + '">' + window.prevyaAvatar(perfil) +
          '<span><span class="pessoa-nome">' + esc(perfil.nome) +
          window.prevyaSeloFuncao(perfil.funcao) + "</span>" +
          '<span class="pessoa-sub">@' + esc(perfil.usuario) + "</span></span></a>";
      } else {
        euHtml = '<div class="lateral-convite"><p><strong>Ouça antes de sair.</strong></p>' +
          "<p>Posta tua guia, recebe o voto sai/não sai da galera.</p>" +
          '<a class="btn btn-primario" href="entrar.html">Criar conta grátis</a>' +
          '<a class="btn" href="entrar.html?modo=login">Entrar</a></div>';
      }
      lateral.innerHTML = euHtml +
        '<h2 class="lateral-titulo">Sugestões para você</h2>' +
        '<div id="sugestoes"><p class="lateral-vazio">Carregando…</p></div>' +
        '<p class="lateral-regras">Música 60 dias · texto 30 dias.<br>' +
        "Conteúdo postado não é protegido por registro de direitos autorais — poste com cuidado.</p>";
      window.prevyaCarregarSugestoes(document.getElementById("sugestoes"), 5);
    }

    var rodape = document.getElementById("rodape");
    if (rodape) {
      rodape.innerHTML = "<p>PREVYA · rede social de música da Kynos. " +
        "Música 60 dias · texto 30 dias. Conteúdo postado não é protegido por " +
        "registro de direitos autorais — poste com cuidado.</p>";
    }

    if (!window.prevyaConfigOk()) {
      var aviso = document.getElementById("aviso-config");
      if (aviso) {
        aviso.hidden = false;
        aviso.textContent = "A PREVYA está em preparação: o banco de dados ainda não foi ligado.";
      }
    }

    /* Badge de notificações não lidas. */
    if (perfil && window.prevyaConfigOk()) {
      window.prevyaContar("/rest/v1/prevya_notificacoes?user_id=eq." + perfil.user_id +
        "&lida=eq.false&select=id").then(function (n) {
        document.querySelectorAll("[data-badge]").forEach(function (b) {
          b.hidden = !n;
          b.textContent = n > 99 ? "99+" : String(n);
        });
      });
    }
    return { sessao: sessao, perfil: perfil };
  };
})();
