const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const QRCode = require('qrcode');
const path = require('path');
const fs = require('fs');

const app = express();
const db = new sqlite3.Database('inventario_juzgado.db', (err) => {
    if (err) console.error("Error abriendo BD:", err.message);
});
const PORT = 3050;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.use(express.static(path.join(__dirname, 'public')));

// Módulo 1: Generación de QRs
app.post('/generate', async (req, res) => {
    const cantidad = parseInt(req.body.cantidad) || 10;
    const dominio = req.body.dominio || `http://localhost:${PORT}`;
    const generated = [];

    db.get("SELECT COUNT(*) as count FROM qr_inventory", async (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        let currentCount = row ? row.count : 0;
        
        for (let i = 1; i <= cantidad; i++) {
            const nextNum = String(currentCount + i).padStart(3, '0');
            const qrId = `QR-${nextNum}`;
            const redirectUrl = `${dominio}/registro/${qrId}`;
            
            try {
                const qrDir = path.join(__dirname, 'public/qrs');
                if (!fs.existsSync(qrDir)) fs.mkdirSync(qrDir, { recursive: true });
                
                const filePath = path.join(qrDir, `${qrId}.png`);
                await QRCode.toFile(filePath, redirectUrl);
                
                await new Promise((resolve, reject) => {
                    db.run("INSERT INTO qr_inventory (qr_id, status) VALUES (?, 'vacío')", [qrId], (err) => {
                        if (err) reject(err); else resolve();
                    });
                });
                generated.push(qrId);
            } catch (error) {
                console.error(`Error generando ${qrId}:`, error);
            }
        }
        res.json({ message: `${generated.length} QRs generados exitosamente.`, list: generated });
    });
});

// API para obtener QRs vacíos
app.get('/api/empty-qrs', (req, res) => {
    db.all("SELECT qr_id FROM qr_inventory WHERE status = 'vacío'", (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
    });
});

// Módulo 2: Registro de información
app.post('/api/register', (req, res) => {
    const { qr_id, marca, modelo, serie, juzgado } = req.body;
    db.run(`UPDATE qr_inventory 
            SET marca = ?, modelo = ?, serie = ?, juzgado = ?, status = 'registrado' 
            WHERE qr_id = ? AND status = 'vacío'`, 
            [marca, modelo, serie, juzgado, qr_id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        if (this.changes === 0) return res.status(400).json({ error: "ID no disponible." });
        res.json({ message: "Información asignada correctamente." });
    });
});

// Módulo 3: Lógica de Lectura
app.get('/registro/:id', (req, res) => {
    db.get("SELECT * FROM qr_inventory WHERE qr_id = ?", [req.params.id], (err, row) => {
        if (err || !row) return res.render('error', { message: "QR no encontrado." });
        if (row.status === 'vacío') return res.render('pending', { qr_id: req.params.id });
        res.render('info', { item: row });
    });
});

// Rutas de Páginas
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public/admin.html')));

app.listen(PORT, () => {
    console.log(`>>> Servidor LISTO en http://localhost:${PORT}`);
    console.log(`>>> Ruta admin en http://localhost:${PORT}/admin`);
});
