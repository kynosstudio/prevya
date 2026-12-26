/* PREVYA — cadastro (e-mail+senha, sem confirmação) e login. */
(async function () {
  "use strict";
  var ctx = await prevyaMontarChrome("entrar");
  prevyaLigarOlhinhos();

  /* Link de recuperação de senha chega com token no hash. */
  var hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  var tokenRecuperacao = hash.get("type") === "recovery" ? hash.get("access_token") : null;
  if (tokenRecuperacao) {
    document.getElementById("card-cadastro").hidden = true;
    document.getElementById("card-login").hidden = true;
    document.getElementById("card-redefinir").hidden = false;
    document.getElementById("form-redefinir").addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var erro = document.getElementById("redefinir-erro");
      var senha = document.getElementById("nova-senha").value;
      if (senha.length < 6) {
        erro.textContent = "Senha curta demais: mínimo de 6 caracteres.";
        erro.hidden = false;
        return;
      }
      var btn = document.getElementById("btn-redefinir");
      btn.disabled = true; btn.textContent = "Salvando…";
      try {
        var cfg = window.PREVYA_SUPABASE;
        var r = await fetch(cfg.url + "/auth/v1/user", {
          method: "PUT",
          headers: {
            apikey: cfg.publishableKey,
            Authorization: "Bearer " + tokenRecuperacao,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ password: senha })
        });
        if (!r.ok) throw new Error("Link vencido. Pede outro em Esqueci minha senha.");
        prevyaToast("Senha trocada. Entra com a nova.");
        location.href = "entrar.html?modo=login";
      } catch (e) {
        erro.textContent = e.message || "Não deu pra trocar agora.";
        erro.hidden = false;
        btn.disabled = false; btn.textContent = "Salvar nova senha";
      }
    });
    return;
  }
  if (ctx.sessao) { location.href = "./"; return; }

  var cardCad = document.getElementById("card-cadastro");
  var cardLogin = document.getElementById("card-login");
  document.getElementById("mostrar-login").addEventListener("click", function () {
    cardCad.hidden = true; cardLogin.hidden = false;
    document.getElementById("login-email").focus();
  });
  document.getElementById("mostrar-cadastro").addEventListener("click", function () {
    cardLogin.hidden = true; cardCad.hidden = false;
    document.getElementById("cad-nome").focus();
  });
  if (new URLSearchParams(location.search).get("modo") === "login") {
    cardCad.hidden = true; cardLogin.hidden = false;
  }

  document.getElementById("esqueci-senha").addEventListener("click", async function () {
    var email = document.getElementById("login-email").value.trim();
    var erro = document.getElementById("login-erro");
    var ok = document.getElementById("login-ok");
    erro.hidden = true; ok.hidden = true;
    if (!email) {
      erro.textContent = "Escreve teu e-mail aqui em cima e toca de novo.";
      erro.hidden = false;
      document.getElementById("login-email").focus();
      return;
    }
    try {
      var cfg = window.PREVYA_SUPABASE;
      var r = await fetch(cfg.url + "/auth/v1/recover", {
        method: "POST",
        headers: { apikey: cfg.publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email,
          redirect_to: new URL("entrar.html", location.href).href
        })
      });
      if (!r.ok) throw new Error("Não deu pra enviar agora. Tenta de novo já já.");
      ok.textContent = "Se esse e-mail tiver conta, o link pra trocar a senha chega nele.";
      ok.hidden = false;
    } catch (e) {
      erro.textContent = e.message;
      erro.hidden = false;
    }
  });

  function mostrarErro(id, msg) {
    var el = document.getElementById(id);
    el.textContent = msg; el.hidden = false;
  }
  function traduzir(msg) {
    msg = String(msg || "");
    if (/already registered|already exists/i.test(msg)) return "Esse e-mail já tem conta. Tenta entrar.";
    if (/invalid login credentials/i.test(msg)) return "E-mail ou senha não conferem.";
    if (/password.*(short|6)/i.test(msg)) return "Senha curta demais: mínimo de 6 caracteres.";
    if (/valid email|invalid email/i.test(msg)) return "Esse e-mail não parece válido.";
    if (msg === "config") return "A PREVYA ainda está em preparação: o banco não foi ligado.";
    return msg || "Algo deu errado. Tenta de novo.";
  }

  document.getElementById("form-cadastro").addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var erro = document.getElementById("cadastro-erro"); erro.hidden = true;
    var nome = document.getElementById("cad-nome").value.trim();
    var usuario = document.getElementById("cad-usuario").value.trim().toLowerCase().replace(/^@/, "");
    var funcaoEl = document.querySelector('input[name="funcao"]:checked');
    var email = document.getElementById("cad-email").value.trim();
    var senha = document.getElementById("cad-senha").value;
    if (!nome) return mostrarErro("cadastro-erro", "Me diz seu nome.");
    if (!/^[a-z0-9_]{3,20}$/.test(usuario)) {
      return mostrarErro("cadastro-erro", "@usuário precisa ter 3 a 20 caracteres: letras minúsculas, números e _.");
    }
    if (!funcaoEl) return mostrarErro("cadastro-erro", "Escolhe o que você é: artista, beatmaker, produtor, engenheiro de mix ou curioso.");
    if (!email || senha.length < 6) return mostrarErro("cadastro-erro", "E-mail válido e senha com 6+ caracteres.");

    var btn = document.getElementById("btn-cadastrar");
    btn.disabled = true; btn.textContent = "Criando conta…";
    try {
      if (prevyaConfigOk()) {
        var existe = await prevyaRest("/rest/v1/prevya_perfis?usuario=eq." +
          encodeURIComponent(usuario) + "&select=usuario");
        if (existe.dados && existe.dados.length) {
          throw new Error("Esse @usuário já está em uso. Escolhe outro.");
        }
      }
      var dados = await prevyaAuth("/signup", {
        email: email, password: senha,
        data: { nome: nome, usuario: usuario, funcao: funcaoEl.value }
      });
      if (dados.access_token) {
        prevyaSalvarSessao(dados);
        location.href = "perfil.html?u=" + encodeURIComponent(usuario);
      } else {
        /* Sem confirmação o esperado é sessão direta; se o projeto estiver
           com confirmação ligada, tenta login e avisa com honestidade. */
        try {
          var login = await prevyaAuth("/token?grant_type=password", { email: email, password: senha });
          prevyaSalvarSessao(login);
          location.href = "perfil.html?u=" + encodeURIComponent(usuario);
        } catch (e2) {
          mostrarErro("cadastro-erro", "Conta criada. Se pedirem confirmação no seu e-mail, confirma lá e volta pra entrar.");
          cardCad.hidden = true; cardLogin.hidden = false;
        }
      }
    } catch (e) {
      mostrarErro("cadastro-erro", traduzir(e.message));
    } finally {
      btn.disabled = false; btn.textContent = "Criar conta e entrar";
    }
  });

  document.getElementById("form-login").addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var erro = document.getElementById("login-erro"); erro.hidden = true;
    var email = document.getElementById("login-email").value.trim();
    var senha = document.getElementById("login-senha").value;
    var btn = document.getElementById("btn-entrar");
    btn.disabled = true; btn.textContent = "Entrando…";
    try {
      var dados = await prevyaAuth("/token?grant_type=password", { email: email, password: senha });
      prevyaSalvarSessao(dados);
      location.href = "./";
    } catch (e) {
      mostrarErro("login-erro", traduzir(e.message));
    } finally {
      btn.disabled = false; btn.textContent = "Entrar";
    }
  });
})();
