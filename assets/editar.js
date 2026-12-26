/* PREVYA — editar o próprio perfil (nome, bio, função, foto no Storage). */
(async function () {
  "use strict";
  var ctx = await prevyaMontarChrome("perfil");
  if (!ctx.sessao) { location.href = "entrar.html?modo=login"; return; }
  var perfil = ctx.perfil;
  var erroEl = document.getElementById("editar-erro");
  var okEl = document.getElementById("editar-ok");
  function erro(msg) { erroEl.textContent = msg; erroEl.hidden = false; okEl.hidden = true; }

  if (!perfil) {
    erro("Seu perfil ainda não foi criado. Sai e entra de novo; se continuar, avisa o admin.");
    document.getElementById("btn-salvar").disabled = true;
    return;
  }
  document.getElementById("foto-atual").innerHTML = prevyaAvatar(perfil, true);
  document.getElementById("ed-nome").value = perfil.nome || "";
  var bio = document.getElementById("ed-bio");
  bio.value = perfil.bio || "";
  var contador = document.getElementById("bio-contador");
  contador.textContent = String(bio.value.length);
  bio.addEventListener("input", function () { contador.textContent = String(bio.value.length); });
  var radio = document.querySelector('input[name="funcao"][value="' + perfil.funcao + '"]');
  if (radio) radio.checked = true;

  document.getElementById("form-editar").addEventListener("submit", async function (ev) {
    ev.preventDefault();
    erroEl.hidden = true; okEl.hidden = true;
    var nome = document.getElementById("ed-nome").value.trim();
    var funcaoEl = document.querySelector('input[name="funcao"]:checked');
    if (!nome) return erro("Nome não pode ficar vazio.");
    if (!funcaoEl) return erro("Escolhe sua função.");
    var btn = document.getElementById("btn-salvar");
    btn.disabled = true; btn.textContent = "Salvando…";
    try {
      var fotoUrl = perfil.foto_url || "";
      var arquivo = document.getElementById("ed-foto").files[0];
      if (arquivo) {
        if (arquivo.size > 2 * 1024 * 1024) throw new Error("Foto maior que 2 MB. Escolhe uma menor.");
        var ext = (arquivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        var caminho = perfil.user_id + "/avatar." + ext;
        var sessao = await prevyaRenovarSessao();
        var cfg = window.PREVYA_SUPABASE;
        var up = await fetch(cfg.url + "/storage/v1/object/prevya-avatars/" + caminho, {
          method: "POST",
          headers: {
            apikey: cfg.publishableKey,
            Authorization: "Bearer " + sessao.access_token,
            "Content-Type": arquivo.type || "image/jpeg",
            "x-upsert": "true"
          },
          body: arquivo
        });
        if (!up.ok) throw new Error("Não deu pra subir a foto agora.");
        fotoUrl = cfg.url + "/storage/v1/object/public/prevya-avatars/" + caminho +
          "?v=" + Date.now();
      }
      await prevyaRest("/rest/v1/prevya_perfis?user_id=eq." + perfil.user_id, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: { nome: nome, bio: bio.value.trim(), funcao: funcaoEl.value, foto_url: fotoUrl }
      });
      okEl.textContent = "Perfil salvo.";
      okEl.hidden = false;
      document.getElementById("foto-atual").innerHTML =
        prevyaAvatar({ nome: nome, foto_url: fotoUrl }, true);
    } catch (e) {
      erro(e.message === "config"
        ? "A PREVYA ainda está em preparação: o banco não foi ligado."
        : (e.message || "Não deu pra salvar agora."));
    } finally {
      btn.disabled = false; btn.textContent = "Salvar";
    }
  });
})();
