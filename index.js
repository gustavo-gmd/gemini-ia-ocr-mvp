/**
 * MVP de Extração Multimodal com IA (Gemini 2.5 Flash)
 * Versão adaptada para leitura nativa de PDFs e controle estrito de concorrência (5 RPM).
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const axios = require('axios');

const apiKey = process.env.GEMINI_API_KEY || "";
const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";

/**
 * Função utilitária para pausa programada (backoff e controle de rate-limit).
 * @param {number} ms - Tempo de espera em milissegundos.
 * @returns {Promise<void>}
 */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Identifica o MimeType adequado com base na extensão do ficheiro.
 * @param {string} caminhoFicheiro - Caminho completo do ficheiro.
 * @returns {string|null} - Retorna o MimeType correspondente ou null se não for suportado.
 */
function obterMimeType(caminhoFicheiro) {
    const extensao = path.extname(caminhoFicheiro).toLowerCase();
    switch (extensao) {
        case '.pdf':
            return 'application/pdf';
        case '.png':
            return 'image/png';
        case '.jpg':
        case '.jpeg':
            return 'image/jpeg';
        case '.webp':
            return 'image/webp';
        default:
            return null; // Tipos não suportados diretamente por inlineData (.xlsx, .tif, etc.)
    }
}

/**
 * Realiza um teste de conexão rápido para validar a API Key no arranque do microsserviço.
 */
async function testarLigacaoAPI() {
    console.log("🔍 Validando credenciais e testando conexão com o Gemini via Axios...");
    
    if (!apiKey) {
        console.error("\n❌ ERRO: A variável GEMINI_API_KEY não foi encontrada no seu arquivo .env!");
        return false;
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
    const payload = {
        contents: [{ parts: [{ text: "Responda apenas com a palavra 'CONECTADO'." }] }]
    };

    try {
        const response = await axios.post(url, payload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 10000
        });

        const textoResposta = response.data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        return !!(textoResposta && textoResposta.toUpperCase().includes("CONECTADO"));
    } catch (erro) {
        console.error(`\n❌ ERRO DE CONEXÃO: Não foi possível conectar ao endpoint.`);
        if (erro.response) {
            console.error(`Detalhes da API (${erro.response.status}):`, JSON.stringify(erro.response.data));
        }
        return false;
    }
}

/**
 * Executa chamadas para a API do Gemini utilizando tratamento de falhas resiliente.
 */
async function chamarGemini(prompt, fileBuffer, mimeType, responseSchema) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
    const base64Data = fileBuffer.toString('base64');
    
    const payload = {
        contents: [
            {
                parts: [
                    { text: prompt },
                    {
                        inlineData: {
                            mimeType: mimeType,
                            data: base64Data
                        }
                    }
                ]
            }
        ],
        generationConfig: {
            responseMimeType: "application/json",
            responseSchema: responseSchema
        }
    };

    let tentativas = 3;
    let atraso = 2000;

    while (tentativas > 0) {
        try {
            const response = await axios.post(url, payload, {
                headers: { 'Content-Type': 'application/json' }
            });
            const textoResposta = response.data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!textoResposta) throw new Error("Conteúdo retornado vazio.");
            return JSON.parse(textoResposta);
        } catch (erro) {
            tentativas--;
            if (tentativas === 0) {
                const detalhesErro = erro.response ? JSON.stringify(erro.response.data) : erro.message;
                throw new Error(`Falhas consecutivas excedidas. Causa: ${detalhesErro}`);
            }
            await esperar(atraso);
            atraso *= 2;
        }
    }
}

async function processarBrasiliense(caminhoFicheiro, mimeType) {
    const tempoInicial = Date.now();
    try {
        const fileBuffer = fs.readFileSync(caminhoFicheiro);
        const prompt = `Analise este documento da Brasiliense. Procure a tabela do "Histórico da Nota de Débito" que começa com "020". Extraia o valor total, a moeda (currency) e todos os itens da tabela contendo id, name, unit_price, amount e total_price.`;
        
        const schema = {
            type: "OBJECT",
            properties: {
                price: {
                    type: "OBJECT",
                    properties: {
                        total: { type: "STRING" },
                        currency: { type: "STRING" }
                    },
                    required: ["total", "currency"]
                },
                items: {
                    type: "ARRAY",
                    items: {
                        type: "OBJECT",
                        properties: {
                            id: { type: "STRING" },
                            name: { type: "STRING" },
                            unit_price: { type: "STRING" },
                            amount: { type: "STRING" },
                            total_price: { type: "STRING" }
                        },
                        required: ["id", "name", "amount", "total_price"]
                    }
                }
            },
            required: ["price", "items"]
        };

        const resultado = await chamarGemini(prompt, fileBuffer, mimeType, schema);
        return {
            status: { status: "success", process_time: `${((Date.now() - tempoInicial) / 1000).toFixed(2)}s` },
            price: resultado.price,
            items_length: resultado.items.length,
            items: resultado.items
        };
    } catch (erro) {
        return {
            status: { status: "error", process_time: "0s", details: erro.message },
            items: [],
            items_length: 0
        };
    }
}

async function processarConhecimentoEmbarque(caminhoFicheiro, mimeType) {
    const tempoInicial = Date.now();
    try {
        const fileBuffer = fs.readFileSync(caminhoFicheiro);
        const prompt = `Analise este documento de Conhecimento de Embarque. Procure pela página ou seção "ATTACHMENT FOR". Na coluna "DESCRIPTION OF GOODS", encontre as informações de INVOICE, WEIGHT e VOLUME. Monte objetos contendo invoice, weight, weight_type, volume e volume_type. Extraia também os totais gerais de peso e volume.`;

        const schema = {
            type: "OBJECT",
            properties: {
                total: {
                    type: "OBJECT",
                    properties: { weight: { type: "STRING" }, volume: { type: "STRING" } },
                    required: ["weight", "volume"]
                },
                items: {
                    type: "ARRAY",
                    items: {
                        type: "OBJECT",
                        properties: {
                            invoice: { type: "STRING" },
                            weight: { type: "STRING" },
                            weight_type: { type: "STRING" },
                            volume: { type: "STRING" },
                            volume_type: { type: "STRING" }
                        },
                        required: ["invoice", "weight", "weight_type", "volume", "volume_type"]
                    }
                }
            },
            required: ["total", "items"]
        };

        const resultado = await chamarGemini(prompt, fileBuffer, mimeType, schema);
        return {
            status: { status: "success", process_time: `${Date.now() - tempoInicial}ms` },
            total: resultado.total,
            items: resultado.items
        };
    } catch (erro) {
        return { status: { status: "error", process_time: "0ms", details: erro.message }, items: [] };
    }
}

async function processarFaturaComercial(caminhoFicheiro, mimeType) {
    const nomeFicheiro = path.basename(caminhoFicheiro);
    try {
        const fileBuffer = fs.readFileSync(caminhoFicheiro);
        const prompt = `Analise esta Fatura Comercial. Identifique o número da fatura (invoice number) e o emissor/exportador (issuer/exporter).`;

        const schema = {
            type: "OBJECT",
            properties: {
                invoice: { type: "STRING" },
                issuer: { type: "STRING" }
            },
            required: ["invoice", "issuer"]
        };

        const resultado = await chamarGemini(prompt, fileBuffer, mimeType, schema);
        return { fileName: nomeFicheiro, status: "success", invoice: resultado.invoice, issuer: resultado.issuer };
    } catch (erro) {
        return { fileName: nomeFicheiro, status: "error", invoice: "", issuer: "", details: erro.message };
    }
}

/**
 * Orquestração do processamento local.
 */
async function main() {
    console.log("=========================================");
    console.log("A iniciar Verificação de Ambiente... 🚀");
    console.log("=========================================");

    const pastaFicheiros = path.join(__dirname, 'file');

    if (!fs.existsSync(pastaFicheiros)) {
        console.error(`\n❌ ERRO: A pasta '${pastaFicheiros}' não foi encontrada!`);
        process.exit(1);
    }

    const apiDisponivel = await testarLigacaoAPI();
    if (!apiDisponivel) {
        console.error("🛑 Execução abortada devido a falha na validação de acesso à API.");
        process.exit(1);
    }

    console.log("✅ Ligação validada com sucesso!");
    const ficheiros = fs.readdirSync(pastaFicheiros);
    console.log(`📂 Ficheiros detetados: [ ${ficheiros.join(', ')} ]\n`);

    const output = {
        brasiliense: null,
        conhecimento_embarque: null,
        faturas_comerciais: { status: { status: "success", process_time: "0ms" }, items_length: { success: 0, error: 0 }, items: [] }
    };

    const tempoInicioFaturas = Date.now();

    for (const ficheiro of ficheiros) {
        const caminhoFicheiro = path.join(pastaFicheiros, ficheiro);
        const nomeMinusculo = ficheiro.toLowerCase();
        
        // Validação e captura de MimeType dinâmico
        const mimeType = obterMimeType(caminhoFicheiro);
        if (!mimeType) {
            console.log(`⚠️ Ficheiro ignorado por formato não suportado pela API (.xlsx/.tif): ${ficheiro}`);
            continue;
        }

        if (nomeMinusculo.includes('020') || nomeMinusculo.includes('brasiliense')) {
            console.log(`⚙️ A processar Nota Brasiliense (PDF): ${ficheiro}...`);
            output.brasiliense = await processarBrasiliense(caminhoFicheiro, mimeType);
        } 
        else if (nomeMinusculo.includes('conhecimento') || nomeMinusculo.includes('embarque')) {
            console.log(`⚙️ A processar Conhecimento de Embarque (PDF): ${ficheiro}...`);
            output.conhecimento_embarque = await processarConhecimentoEmbarque(caminhoFicheiro, mimeType);
        } 
        else if (nomeMinusculo.includes('fatura') || nomeMinusculo.includes('invoice')) {
            console.log(`⚙️ A processar Fatura Comercial (PDF): ${ficheiro}...`);
            const resultadoFatura = await processarFaturaComercial(caminhoFicheiro, mimeType);
            output.faturas_comerciais.items.push(resultadoFatura);
            if (resultadoFatura.status === "success") {
                output.faturas_comerciais.items_length.success++;
            } else {
                output.faturas_comerciais.items_length.error++;
            }
        } else {
            console.log(`❔ Ficheiro ignorado (sem regra de mapeamento): ${ficheiro}`);
            continue;
        }

        // Delay de 13 segundos para garantir que não estoura o teto de 5 RPM da conta free
        console.log("⏳ Aguardando cooldown de 13 segundos para respeitar o limite de 5 RPM da quota...");
        await esperar(13000);
    }

    output.faturas_comerciais.status.process_time = `${Date.now() - tempoInicioFaturas}ms`;

    if (!output.brasiliense) {
        output.brasiliense = { status: { status: "error", details: "Ficheiro Brasiliense correspondente não processado." }, items: [], items_length: 0 };
    }
    if (!output.conhecimento_embarque) {
        output.conhecimento_embarque = { status: { status: "error", details: "Ficheiro Conhecimento de Embarque não processado." }, items: [] };
    }

    console.log("\n=========================================");
    console.log("Resultado Consolidado do Processamento:");
    console.log("=========================================");
    console.log(JSON.stringify(output, null, 2));
}

main();