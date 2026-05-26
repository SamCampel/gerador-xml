const express = require("express");
const path = require("path");
const fs = require("fs");
const sqlite3 = require("sqlite3").verbose();
const { create } = require("xmlbuilder2");
const PDFDocument = require("pdfkit");
const multer = require("multer");

const app = express();
const upload = multer({ dest: path.join(__dirname, "uploads") });

const db = new sqlite3.Database(path.join(__dirname, "database.db"));

function ensureDirectory(directory) {
    if (!fs.existsSync(directory)) {
        fs.mkdirSync(directory, { recursive: true });
    }
}

ensureDirectory(path.join(__dirname, "recibos"));
ensureDirectory(path.join(__dirname, "uploads"));
ensureDirectory(path.join(__dirname, "xml"));

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/recibos", express.static(path.join(__dirname, "recibos")));
app.set("view engine", "ejs");

db.run(`
CREATE TABLE IF NOT EXISTS recibos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente TEXT,
    valor REAL,
    descricao TEXT,
    data TEXT
)
`);

app.get("/", (req, res) => {
    res.render("index");
});

app.get("/gerar-recibo", (req, res) => {
    res.render("gerar-recibo");
});

app.get("/gerar-xml", (req, res) => {
    res.render("gerar-xml");
});

app.post("/gerar-xml", (req, res) => {
    const { empresa, cnpj, cliente, valor, categoria, data } = req.body;
    const dados = {
        lancamento: {
            empresa,
            cnpj,
            cliente,
            valor,
            categoria,
            data
        }
    };

    const xml = create(dados).end({ prettyPrint: true });
    const nomeArquivo = `lancamento-${Date.now()}.xml`;
    const caminho = path.join(__dirname, "xml", nomeArquivo);

    fs.writeFileSync(caminho, xml);
    res.download(caminho, nomeArquivo, (err) => {
        if (err) {
            console.error(err);
            return res.status(500).send("Erro ao gerar XML.");
        }
    });
});

app.post("/gerar", (req, res) => {
    const { cliente, valor, descricao } = req.body;
    const data = new Date().toLocaleDateString("pt-BR");

    db.run(
        `INSERT INTO recibos (cliente, valor, descricao, data) VALUES (?, ?, ?, ?)`,
        [cliente, valor, descricao, data],
        function (err) {
            if (err) {
                console.error(err);
                return res.status(500).send("Erro ao gerar recibo.");
            }

            const id = this.lastID;
            const doc = new PDFDocument();
            const filePath = path.join(__dirname, "recibos", `recibo-${id}.pdf`);

            doc.pipe(fs.createWriteStream(filePath));
            doc.fontSize(22).text("RECIBO", { align: "center" });
            doc.moveDown();
            doc.fontSize(14).text(`Recibo Nº: ${id}`);
            doc.text(`Cliente: ${cliente}`);
            doc.text(`Valor: R$ ${Number(valor).toFixed(2)}`);
            doc.text(`Descrição: ${descricao || "-"}`);
            doc.text(`Data: ${data}`);
            doc.end();

            res.redirect("/historico");
        }
    );
});

app.get("/historico", (req, res) => {
    db.all("SELECT * FROM recibos ORDER BY id DESC", [], (err, rows) => {
        if (err) {
            console.error(err);
            return res.status(500).send("Erro ao carregar histórico.");
        }

        res.render("historico-recibos", {
            recibos: rows
        });
    });
});

app.get("/deletar/:id", (req, res) => {
    const id = req.params.id;
    const filePath = path.join(__dirname, "recibos", `recibo-${id}.pdf`);

    db.run("DELETE FROM recibos WHERE id = ?", [id], (err) => {
        if (err) {
            console.error(err);
            return res.status(500).send("Erro ao deletar recibo.");
        }

        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }

        res.redirect("/historico");
    });
});

app.get("/leitor-inpi", (req, res) => {
    res.render("leitor-inpi");
});

app.post("/upload", upload.single("pdf"), async (req, res) => {
    if (!req.file) {
        return res.status(400).send("Envie um arquivo PDF.");
    }

    try {
        const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.js");
        const palavra = req.body.palavra.toLowerCase();
        const dataBuffer = new Uint8Array(fs.readFileSync(req.file.path));

        const pdf = await pdfjsLib.getDocument({ data: dataBuffer }).promise;
        const paginasEncontradas = [];
        let totalOcorrencias = 0;
        const limite = Math.min(pdf.numPages, 500);

        for (let i = 1; i <= limite; i++) {
            const pagina = await pdf.getPage(i);
            const conteudo = await pagina.getTextContent();
            const texto = conteudo.items.map((item) => item.str).join(" ").toLowerCase();
            const ocorrencias = texto.split(palavra).length - 1;

            if (ocorrencias > 0) {
                paginasEncontradas.push({ pagina: i, ocorrencias });
                totalOcorrencias += ocorrencias;
            }
        }

        fs.unlinkSync(req.file.path);

        res.render("resultado-leitor-pdf", {
            palavra,
            total: totalOcorrencias,
            paginas: paginasEncontradas
        });
    } catch (erro) {
        console.error(erro);
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
        res.status(500).send("Erro ao processar o PDF.");
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});

