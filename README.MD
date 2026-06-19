# MVP de Extração Multimodal de Dados com IA (Gemini 2.5 Flash)

Este projeto consiste em um MVP (Mínimo Produto Viável) desenvolvido em Node.js para analisar, via visão computacional e inteligência artificial (OCR Multimodal), documentos escaneados e PDFs nativos de comércio exterior e finanças.

O objetivo do microsserviço é ler arquivos na pasta `./file`, identificar o tipo do documento e extrair dados estruturados em JSON para três cenários críticos:
1. **Nota de Débito da Brasiliense** (Histórico que inicia com "020").
2. **Conhecimento de Embarque** (Seção "ATTACHMENT FOR", colunas de pesos e volumes por fatura).
3. **Faturas Comerciais** (Número da fatura e Emissor/Exportador).

---

## 🛠️ Pré-requisitos

Para executar este projeto localmente, certifique-se de ter instalado em sua máquina:
* **Node.js** (Versão estável recomendada: v18.x ou v22.x)
* Gerenciador de pacotes **npm**

---

## ⚙️ Instalação e Configuração

1. **Instale as dependências de produção necessárias:**
```bash
   npm install
```
2. **Configure suas variáveis de ambiente:**
    * Copie o arquivo `.env.example` para `.env` na raiz do projeto:
```bash
   cp .env.example .env
```
   * Abra o arquivo `.env` e adicione sua chave de API válida do Gemini na variável `GEMINI_API_KEY`.

3. **Crie a pasta de arquivos locais:**
   Certifique-se de que a pasta `file` existe no mesmo nível do arquivo principal (`index.js`).

---

## 📂 Como Alimentar o MVP com Testes

Para que as regras do loop de processamento do MVP identifiquem os seus arquivos automaticamente por nome na pasta `./file/`, adote as seguintes nomenclaturas nos arquivos de teste:

* **Brasiliense (PDF/PNG):** Nome do arquivo deve conter `020126012815` ou a palavra `brasiliense`.
* **Conhecimento de Embarque (PDF/PNG):** Nome do arquivo deve conter a palavra `conhecimento` ou `embarque`.
* **Fatura Comercial (PDF/PNG):** Nome do arquivo deve conter a palavra `fatura` ou `invoice`.

*Nota: Arquivos nos formatos `.xlsx` (Excel) ou `.tif` (Tiff) não possuem suporte nativo no endpoint multimodal atual da API do Gemini e serão pulados automaticamente de forma limpa pelo fluxo.*

---

## 🚀 Execução

Execute o script de processamento principal:

```bash
node index.js
```

## ⏳ Controle de Rate Limit (Cota Free de 5 RPM)

Pensando nas regras rígidas do plano gratuito da API do Gemini (limite estrito de 5 requisições por minuto), o código possui um temporizador (throttle) que aplica uma pausa de 13 segundos obrigatoriamente após processar cada documento do lote. Não altere este valor caso esteja rodando sob a camada free para evitar bloqueios temporários de requisições (Erro 429 - Resource Exhausted).


# 📄 Formato de Retorno Esperado (JSON)
O script imprimirá no console um único JSON consolidado no seguinte schema:

```JSON
{
  "brasiliense": {
    "status": { "status": "success", "process_time": "1.23s" },
    "price": { "total": "31.158,68", "currency": "BRL" },
    "items_length": 1,
    "items": [
      { "id": "985", "name": "IOF...", "unit_price": "", "amount": "1", "total_price": "947,93" }
    ]
  },
  "conhecimento_embarque": {
    "status": { "status": "success", "process_time": "2399ms" },
    "total": { "weight": "10727,680", "volume": "47,808" },
    "items": [
      { "invoice": "2323", "weight": "472", "weight_type": "KG", "volume": "5.0", "volume_type": "CBM" }
    ]
  },
  "faturas_comerciais": {
    "status": { "status": "success", "process_time": "4500ms" },
    "items_length": { "success": 2, "error": 0 },
    "items": [
      { "fileName": "Fatura Comercial - Invoice.PDF", "status": "success", "invoice": "23423", "issuer": "Todenko (DongGuan)" }
    ]
  }
}
```

## 🔒 Segurança e Git
O script imprimirá no console um único JSON consolidado no seguinte schema:

Os arquivos de configuração local `(.env)` e os documentos confidenciais de teste adicionados na pasta `file/` estão listados no .gitignore para prevenir vazamentos acidentais em repositórios públicos (GitHub/GitLab).

Para manter a estrutura da pasta vazia mapeada no Git, existe um arquivo oculto `.gitkeep` dentro do diretório de arquivos. Nunca remova este marcador.