/* PREVYA — postar de verdade: música/guia (60 dias) e escrito (30 dias).
   Upload nos buckets na pasta do dono; criado_em/expira_em são do servidor.
   Também edita o próprio post (?editar=id) sem mudar lançamento/validade. */
(async function () {
  "use strict";
  var ctx = await prevyaMontarChrome("postar");
  document.getElementById("aviso-postar-musica").innerHTML = prevyaAvisoDireitos();
  document.getElementById("aviso-postar-texto").innerHTML = prevyaAvisoDireitos();

  if (!ctx.sessao) { location.href = "entrar.html?modo=login"; return; }
  var eu = ctx.perfil;
  var erroEl = document.getElementById("postar-erro");
  function erro(msg) {
    erroEl.textContent = msg; erroEl.hidden = false;
    erroEl.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  if (!eu) {
    erro("Seu perfil ainda não foi criado. Sai e entra de novo; se continuar, avisa o admin.");
    return;
  }

  var abaMusica = document.getElementById("aba-musica");
  var abaTexto = document.getElementById("aba-texto");
  var formMusica = document.getElementById("form-musica");
  var formTexto = document.getElementById("form-texto");
  function mostrar(tipo) {
    var musica = tipo === "musica";
    abaMusica.setAttribute("aria-selected", String(musica));
    abaTexto.setAttribute("aria-selected", String(!musica));
    formMusica.hidden = !musica;
    formTexto.hidden = musica;
    erroEl.hidden = true;
  }
  abaMusica.addEventListener("click", function () { mostrar("musica"); });
  abaTexto.addEventListener("click", function () { mostrar("texto"); });
  if (new URLSearchParams(location.search).get("tipo") === "texto") mostrar("texto");

  var descricao = document.getElementById("post-descricao");
  var contador = document.getElementById("descricao-contador");
  descricao.addEventListener("input", function () {
    contador.textContent = String(descricao.value.length);
  });

  /* Arquivos escolhidos: nome, prévia da capa, duração do áudio. */
  var inputAudio = document.getElementById("post-audio");
  var inputCapa = document.getElementById("post-capa");
  var duracaoSeg = null;
  inputAudio.addEventListener("change", function () {
    var arq = inputAudio.files[0];
    var nome = document.getElementById("audio-nome");
    duracaoSeg = null;
    if (!arq) { nome.hidden = true; return; }
    nome.hidden = false;
    nome.textContent = arq.name + " · " + (arq.size / 1048576).toFixed(1) + " MB";
    document.getElementById("audio-rotulo").textContent = "Trocar áudio";
    var url = URL.createObjectURL(arq);
    var sonda = new Audio();
    sonda.preload = "metadata";
    sonda.onloadedmetadata = function () {
      if (isFinite(sonda.duration) && sonda.duration > 0) {
        duracaoSeg = Math.round(sonda.duration);
        nome.textContent += " · " + Math.floor(duracaoSeg / 60) + ":" +
          String(duracaoSeg % 60).padStart(2, "0");
      }
      URL.revokeObjectURL(url);
    };
    sonda.src = url;
  });
  inputCapa.addEventListener("change", function () {
    var arq = inputCapa.files[0];
    var previa = document.getElementById("capa-preview");
    if (!arq) { previa.hidden = true; return; }
    previa.src = URL.createObjectURL(arq);
    previa.hidden = false;
  });

  function extensao(arquivo, padrao) {
    var ext = (arquivo.name.split(".").pop() || padrao).toLowerCase().replace(/[^a-z0-9]/g, "");
    return ext || padrao;
  }
  function progresso(pct) {
    var caixa = document.getElementById("progresso-musica");
    caixa.hidden = pct == null;
    if (pct != null) caixa.querySelector("i").style.width = pct + "%";
  }

  /* Modo edição: carrega o post, trava o tipo, pré-preenche. */
  var editarId = new URLSearchParams(location.search).get("editar") || "";
  var postEditando = null;
  if (editarId) {
    try {
      var r = await prevyaRest("/rest/v1/prevya_posts?id=eq." +
        encodeURIComponent(editarId) + "&select=*");
      postEditando = (r.dados && r.dados[0]) || null;
    } catch (e) { postEditando = null; }
    if (!postEditando || postEditando.autor_id !== eu.user_id) {
      erro("Esse post não é seu ou não existe mais.");
      formMusica.hidden = true; formTexto.hidden = true;
      return;
    }
    document.getElementById("titulo-postar").textContent = "Editar post";
    document.title = "Editar post — PREVYA";
    mostrar(postEditando.tipo);
    abaMusica.disabled = postEditando.tipo !== "musica";
    abaTexto.disabled = postEditando.tipo !== "texto";
    if (postEditando.tipo === "musica") {
      document.getElementById("post-titulo").value = postEditando.titulo || "";
      document.getElementById("post-estilo").value = postEditando.estilo || "";
      descricao.value = postEditando.descricao || "";
      contador.textContent = String(descricao.value.length);
      document.getElementById("post-letra").value = postEditando.letra || "";
      duracaoSeg = postEditando.duracao_seg || null;
      document.getElementById("audio-rotulo").textContent = "Trocar áudio (opcional)";
      if (postEditando.capa_url) {
        var previa2 = document.getElementById("capa-preview");
        previa2.src = postEditando.capa_url;
        previa2.hidden = false;
      }
      document.getElementById("btn-postar-musica").textContent = "Salvar alterações";
    } else {
      document.getElementById("texto-titulo").value = postEditando.titulo || "";
      document.getElementById("texto-corpo").value = postEditando.letra || postEditando.descricao || "";
      document.getElementById("btn-postar-texto").textContent = "Salvar alterações";
    }
  }

  formMusica.addEventListener("submit", async function (ev) {
    ev.preventDefault();
    erroEl.hidden = true;
    var titulo = document.getElementById("post-titulo").value.trim();
    var audio = inputAudio.files[0];
    var capa = inputCapa.files[0];
    if (!titulo) return erro("Dá um título pra guia.");
    if (!audio && !postEditando) return erro("Escolhe o arquivo de áudio da guia.");
    if (audio) {
      if (!/\.(mp3|wav|m4a|ogg)$/i.test(audio.name)) {
        return erro("Áudio precisa ser MP3, WAV, M4A ou OGG.");
      }
      if (audio.size > 20 * 1024 * 1024) return erro("Áudio maior que 20 MB. Exporta menor e tenta de novo.");
    }
    if (capa && capa.size > 5 * 1024 * 1024) return erro("Capa maior que 5 MB. Escolhe uma menor.");

    var btn = document.getElementById("btn-postar-musica");
    btn.disabled = true;
    try {
      var dados = {
        titulo: titulo,
        estilo: document.getElementById("post-estilo").value.trim(),
        descricao: descricao.value.trim(),
        letra: document.getElementById("post-letra").value.trim()
      };
      var carimbo = Date.now();
      if (audio) {
        btn.textContent = "Subindo áudio…"; progresso(25);
        dados.audio_url = await prevyaUpload("prevya-audio",
          eu.user_id + "/" + carimbo + "." + extensao(audio, "mp3"), audio);
        if (duracaoSeg) dados.duracao_seg = duracaoSeg;
      }
      if (capa) {
        btn.textContent = "Subindo capa…"; progresso(65);
        dados.capa_url = await prevyaUpload("prevya-capas",
          eu.user_id + "/" + carimbo + "." + extensao(capa, "jpg"), capa);
      }
      btn.textContent = postEditando ? "Salvando…" : "Publicando…"; progresso(90);
      var salvo;
      if (postEditando) {
        var rp = await prevyaRest("/rest/v1/prevya_posts?id=eq." + postEditando.id, {
          method: "PATCH", headers: { Prefer: "return=representation" }, body: dados
        });
        salvo = rp.dados && rp.dados[0];
      } else {
        dados.autor_id = eu.user_id;
        dados.tipo = "musica";
        dados.status = "ativo";
        var rn = await prevyaRest("/rest/v1/prevya_posts", {
          method: "POST", headers: { Prefer: "return=representation" }, body: dados
        });
        salvo = rn.dados && rn.dados[0];
      }
      progresso(100);
      prevyaToast(postEditando ? "Post atualizado." : "Guia no ar. Sai ou não sai?");
      location.href = "post.html?id=" + (salvo ? salvo.id : postEditando.id);
    } catch (e) {
      progresso(null);
      erro(e.message === "config" ? "A PREVYA ainda está em preparação: o banco não foi ligado."
        : (e.message || "Não deu pra publicar agora. Tenta de novo já já."));
      btn.disabled = false;
      btn.textContent = postEditando ? "Salvar alterações" : "Publicar guia";
    }
  });

  formTexto.addEventListener("submit", async function (ev) {
    ev.preventDefault();
    erroEl.hidden = true;
    var corpo = document.getElementById("texto-corpo").value.trim();
    if (!corpo) return erro("Escreve o texto, a letra ou a ideia.");
    var btn = document.getElementById("btn-postar-texto");
    btn.disabled = true;
    btn.textContent = postEditando ? "Salvando…" : "Publicando…";
    try {
      var dados = {
        titulo: document.getElementById("texto-titulo").value.trim(),
        letra: corpo
      };
      var salvo;
      if (postEditando) {
        var rp = await prevyaRest("/rest/v1/prevya_posts?id=eq." + postEditando.id, {
          method: "PATCH", headers: { Prefer: "return=representation" }, body: dados
        });
        salvo = rp.dados && rp.dados[0];
      } else {
        dados.autor_id = eu.user_id;
        dados.tipo = "texto";
        dados.status = "ativo";
        var rn = await prevyaRest("/rest/v1/prevya_posts", {
          method: "POST", headers: { Prefer: "return=representation" }, body: dados
        });
        salvo = rn.dados && rn.dados[0];
      }
      prevyaToast(postEditando ? "Post atualizado." : "Texto no ar.");
      location.href = "post.html?id=" + (salvo ? salvo.id : postEditando.id);
    } catch (e) {
      erro(e.message === "config" ? "A PREVYA ainda está em preparação: o banco não foi ligado."
        : (e.message || "Não deu pra publicar agora. Tenta de novo já já."));
      btn.disabled = false;
      btn.textContent = postEditando ? "Salvar alterações" : "Publicar texto";
    }
  });
})();
