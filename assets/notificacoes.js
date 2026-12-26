/* PREVYA — notificações reais dos triggers: seguir/curtida/voto/comentário. */
(async function () {
  "use strict";
  var ctx = await prevyaMontarChrome("notificacoes");
  var estado = document.getElementById("notif-estado");
  var caixa = document.getElementById("notificacoes");

  if (!ctx.sessao) {
    estado.innerHTML = "";
    caixa.innerHTML = '<div class="vazio"><h3>Entre pra ver suas notificações</h3>' +
      "<p>Quem seguir você, curtir, votar e comentar nas suas prévias aparece aqui.</p>" +
      '<a class="btn btn-primario" href="entrar.html">Criar conta grátis</a></div>';
    return;
  }
  if (!prevyaConfigOk()) {
    estado.textContent = "A PREVYA está em preparação: notificações abrem quando o banco for ligado.";
    return;
  }

  var TEXTOS = {
    seguir: "começou a seguir você",
    curtida: "curtiu sua prévia",
    voto: "votou na sua prévia",
    comentario: "comentou na sua prévia"
  };

  try {
    var r = await prevyaRest("/rest/v1/prevya_notificacoes?select=*,ator:prevya_perfis!prevya_notificacoes_ator_id_fkey(nome,usuario,funcao,foto_url)" +
      "&order=criado_em.desc&limit=50");
    var lista = r.dados || [];
    if (!lista.length) {
      estado.innerHTML = "";
      caixa.innerHTML = '<div class="vazio"><h3>Nada por aqui ainda</h3>' +
        "<p>Quando alguém seguir você, curtir, votar ou comentar numa prévia sua, " +
        "a notificação aparece aqui.</p></div>";
      return;
    }
    estado.innerHTML = lista.some(function (n) { return !n.lida; })
      ? '<button type="button" class="btn" id="marcar-lidas">Marcar todas como lidas</button>' : "";
    caixa.innerHTML = lista.map(function (n) {
      var ator = n.ator || {};
      var href = n.post_id ? "post.html?id=" + n.post_id
        : "perfil.html?u=" + encodeURIComponent(ator.usuario || "");
      return '<a class="notif' + (n.lida ? "" : " nao-lida") + '" href="' + esc(href) +
        '" data-notif="' + esc(n.id) + '">' +
        prevyaAvatar(ator) + "<span><strong>" + esc(ator.nome || "Alguém") + "</strong> " +
        esc(TEXTOS[n.tipo] || "interagiu com você") +
        '<span class="quando" style="display:block" title="' + esc(prevyaQuando(n.criado_em)) + '">' +
        esc(prevyaTempoRelativo(n.criado_em)) + "</span></span>" +
        (n.lida ? "" : '<span class="ponto" aria-label="Não lida"></span>') + "</a>";
    }).join("");

    /* Tocar numa notificação marca ela como lida (sem travar a navegação). */
    caixa.querySelectorAll("[data-notif]").forEach(function (link) {
      link.addEventListener("click", function () {
        prevyaRest("/rest/v1/prevya_notificacoes?id=eq." + link.dataset.notif, {
          method: "PATCH", body: { lida: true }, headers: { Prefer: "return=minimal" }
        }).catch(function () { /* segue o baile */ });
      });
    });

    var btn = document.getElementById("marcar-lidas");
    if (btn) {
      btn.addEventListener("click", async function () {
        btn.disabled = true;
        try {
          await prevyaRest("/rest/v1/prevya_notificacoes?lida=eq.false", {
            method: "PATCH", body: { lida: true },
            headers: { Prefer: "return=minimal" }
          });
          location.reload();
        } catch (e) {
          btn.disabled = false;
          prevyaToast("Não deu pra marcar agora. Tenta de novo já já.");
        }
      });
    }
  } catch (e) {
    estado.innerHTML = "";
    caixa.innerHTML = '<div class="vazio"><h3>Não deu pra carregar</h3>' +
      "<p>Tenta de novo já já.</p></div>";
  }
})();
