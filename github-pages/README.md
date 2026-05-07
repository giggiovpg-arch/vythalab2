# FitKeep — Páginas Legais

Este repositório hospeda as páginas legais públicas do aplicativo **FitKeep**:

- **`index.html`** — Solicitação de Exclusão de Conta (URL principal para Google Play)
- **`privacy.html`** — Política de Privacidade (LGPD)
- **`terms.html`** — Termos de Uso

---

## 🚀 Como Hospedar no GitHub Pages (passo-a-passo)

### **Passo 1 — Criar a conta no GitHub**

Se você ainda não tem, crie uma conta gratuita em [github.com/signup](https://github.com/signup).

---

### **Passo 2 — Criar um novo repositório público**

1. Faça login no GitHub.
2. Clique no "+" no canto superior direito → **"New repository"**.
3. **Repository name**: `fitkeep-legal` (ou outro nome de sua preferência)
4. **Description**: `FitKeep — Páginas legais (Privacidade, Termos, Exclusão de Conta)`
5. Marque ✅ **"Public"** (precisa ser público para o GitHub Pages funcionar gratuitamente)
6. Marque ✅ **"Add a README file"**
7. Clique em **"Create repository"**.

---

### **Passo 3 — Fazer upload dos arquivos**

1. Dentro do repositório recém-criado, clique em **"Add file"** → **"Upload files"**.
2. Arraste os 3 arquivos para a página:
   - `index.html`
   - `privacy.html`
   - `terms.html`
3. Role para baixo e clique em **"Commit changes"**.

---

### **Passo 4 — Ativar o GitHub Pages**

1. No repositório, clique em **"Settings"** (engrenagem no topo).
2. No menu da esquerda, clique em **"Pages"**.
3. Em **"Source"**, selecione:
   - **Branch**: `main`
   - **Folder**: `/ (root)`
4. Clique em **"Save"**.
5. Aguarde 1-2 minutos. O GitHub vai mostrar a mensagem:
   > ✅ **Your site is live at `https://SEU-USUARIO.github.io/fitkeep-legal/`**

---

### **Passo 5 — Copiar as URLs e usar no Google Play Console**

Seu site terá 3 URLs públicas:

| Página | URL |
|---|---|
| **Exclusão de Conta** | `https://SEU-USUARIO.github.io/fitkeep-legal/` |
| **Política de Privacidade** | `https://SEU-USUARIO.github.io/fitkeep-legal/privacy.html` |
| **Termos de Uso** | `https://SEU-USUARIO.github.io/fitkeep-legal/terms.html` |

Substitua `SEU-USUARIO` pelo seu nome de usuário do GitHub.

---

## 📋 Onde Inserir Cada URL no Google Play Console

### **Painel principal do app:**

| Campo | URL |
|---|---|
| **URL para exclusão de contas** *(seção "Segurança dos Dados")* | `https://SEU-USUARIO.github.io/fitkeep-legal/` |
| **URL da política de privacidade** *(seção "Configurações da loja")* | `https://SEU-USUARIO.github.io/fitkeep-legal/privacy.html` |

*Termos de Uso é opcional na Play Console — geralmente só é exibido na ficha do app pelo próprio app.*

---

## ✏️ Como editar as páginas no futuro

1. Abra o arquivo no GitHub (`index.html`, `privacy.html` ou `terms.html`).
2. Clique no ícone de **lápis** (Editar arquivo) no canto superior direito.
3. Faça as alterações.
4. Role para baixo e clique em **"Commit changes"**.
5. As mudanças aparecem online em ~1 minuto.

---

## 🌐 Domínio Próprio (Opcional)

Quando você tiver `fitkeep.com.br`:

1. Em **Settings → Pages**, na seção **"Custom domain"**, digite `fitkeep.com.br` e clique em **Save**.
2. No seu provedor de DNS (Registro.br, Cloudflare, etc.), adicione registros:
   - **A** apontando para `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - **CNAME** `www` apontando para `SEU-USUARIO.github.io`
3. Aguarde a propagação (até 24h).
4. Suas URLs ficarão:
   - `https://fitkeep.com.br/` → exclusão de conta
   - `https://fitkeep.com.br/privacy.html` → privacidade
   - `https://fitkeep.com.br/terms.html` → termos

---

## ✅ Checklist Final

- [ ] Repositório `fitkeep-legal` criado como **público**
- [ ] Os 3 arquivos `.html` enviados para o repositório
- [ ] GitHub Pages ativado (Settings → Pages → main / root)
- [ ] URL pública testada no navegador
- [ ] URL de exclusão colada no Google Play Console
- [ ] URL de privacidade colada no Google Play Console
- [ ] (Opcional) Domínio `.com.br` configurado quando disponível

---

## 📞 Contato

📧 contato@fitkeep.com.br
👤 Giovanni Greco — Brasil

*© 2025 Giovanni Greco. FitKeep™. Todos os direitos reservados.*
