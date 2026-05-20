const express = require("express");
const path = require("path");
const fs = require("fs");
const { create } = require("xmlbuilder2");

const app = express();

app.use(express.urlencoded({ extended: true }));
app.use(express.static("public"));

app.set("view engine", "ejs");

app.get("/", (req, res) => {
    res.render("index");
});

app.post("/gerar", (req, res) => {

    const dados = {
        lancamento: {
            empresa: req.body.empresa,
            cnpj: req.body.cnpj,
            cliente: req.body.cliente,
            valor: req.body.valor,
            categoria: req.body.categoria,
            data: req.body.data
        }
    };

    const xml = create(dados).end({
        prettyPrint: true
    });

    const caminho = path.join(__dirname, "xml", "lancamento.xml");

    fs.writeFileSync(caminho, xml);

    res.download(caminho);
});

app.listen(3000, () => {
    console.log("Servidor rodando");
});