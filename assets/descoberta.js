/* PREVYA — descoberta: grade visual de guias + busca por
   artista/@/estilo/título/função + pessoas com seguir. */
(async function () {
  "use strict";
  await prevyaMontarChrome("descoberta");
  var gradeEstado = document.getElementById("grade-estado");
  var pessoasEstado = document.getElementById("pessoas-estado");
  var busca = document.getElementById("busca");
  var chipsCaixa = document.getElementById("chips-funcao");

  var funcaoAtiva = "";
  var chips = [{ valor: "", rotulo: "Tudo" }].concat(
    Object.keys(PREVYA_FUNCOES).map(function (k) {
      return { valor: k, rotulo: PREVYA_FUNCOES[k] };
    }));
  chipsCaixa.innerHTML = chips.map(function (c) {
    return '<button type="button" class="chip" data-funcao="' + esc(c.valor) +
      '" aria-pressed="' + String(c.valor === "") + '">' + esc(c.rotulo) + "</button>";
  }).join("");

  if (!prevyaConfigOk()) {
    gradeEstado.textContent = "A PREVYA está em preparação: a descoberta abre quando o banco for ligado.";
    pessoasEstado.textContent = "";
    return;
  }

  var posts = [], perfis = [], seguindoIds = await prevyaIdsSeguindo();
  try {
    var agora = new Date().toISOString();
    var rp = await prevyaRest("/rest/v1/prevya_posts?select=*,autor:prevya_perfis!prevya_posts_autor_id_fkey(user_id,nome,usuario,funcao,foto_url)" +
      "&status=eq.ativo&expira_em=gt." + encodeURIComponent(agora) +
      "&order=criado_em.desc&limit=90");
    posts = rp.dados || [];
  } catch (e) { posts = []; }
  try {
    var ru = await prevyaRest("/rest/v1/prevya_perfis?select=user_id,nome,usuario,funcao,bio,foto_url,criado_em" +
      "&order=criado_em.desc&limit=90");
    perfis = ru.dados || [];
  } catch (e) { perfis = []; }

  function normalizar(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function renderizar() {
    var termo = normalizar(busca.value.trim().replace(/^@/, ""));
    var postsFiltrados = posts.filter(function (post) {
      var a = post.autor || {};
      if (funcaoAtiva && a.funcao !== funcaoAtiva) return false;
      if (!termo) return true;
      return [post.titulo, post.estilo, a.nome, a.usuario,
        PREVYA_FUNCOES[a.funcao] || ""].some(function (campo) {
        return normalizar(campo).indexOf(termo) !== -1;
      });
    });
    document.getElementById("grade").innerHTML = postsFiltrados.map(prevyaTilePost).join("");
    gradeEstado.textContent = postsFiltrados.length ? "" :
      (posts.length ? "Nada com esse termo por aqui. Tenta outro nome, estilo ou função."
                    : "Nenhuma guia no ar ainda. A primeira postada aparece nesta grade.");

    var pessoasFiltradas = perfis.filter(function (p) {
      if (funcaoAtiva && p.funcao !== funcaoAtiva) return false;
      if (!termo) return true;
      return [p.nome, p.usuario, PREVYA_FUNCOES[p.funcao] || ""].some(function (campo) {
        return normalizar(campo).indexOf(termo) !== -1;
      });
    });
    document.getElementById("pessoas").innerHTML = pessoasFiltradas.map(function (p) {
      return prevyaLinhaPessoa(p, seguindoIds.indexOf(p.user_id) !== -1,
        "@" + p.usuario + (p.bio ? " · " + p.bio : ""));
    }).join("");
    pessoasEstado.textContent = pessoasFiltradas.length ? "" :
      (perfis.length ? "Ninguém com esse termo ainda."
                     : "Seja o primeiro da oficina: cria sua conta e aparece aqui.");
  }

  busca.addEventListener("input", renderizar);
  chipsCaixa.addEventListener("click", function (e) {
    var botao = e.target.closest("[data-funcao]");
    if (!botao) return;
    funcaoAtiva = botao.dataset.funcao;
    chipsCaixa.querySelectorAll(".chip").forEach(function (c) {
      c.setAttribute("aria-pressed", String(c === botao));
    });
    renderizar();
  });
  renderizar();
})();
