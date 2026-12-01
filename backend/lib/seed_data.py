"""Demo data for CS Hub: clients across CSGourmet / CSEmp / CSEmite plus 12+ months of billing."""

import calendar
import random
import unicodedata
import uuid
from datetime import date, timedelta

from lib.dates import today_iso
from lib.db import db

PLANS = {
    "CSGourmet": [("Essencial", 149.90), ("Profissional", 249.90), ("Rede", 449.00)],
    "CSEmp": [("Start", 129.90), ("Business", 289.90), ("Enterprise", 499.00)],
    "CSEmite": [("Básico", 89.90), ("Plus", 159.90), ("Ilimitado", 299.00)],
}

NAMES = {
    "CSGourmet": [
        ("Pizzaria Bella Napoli", "São Paulo/SP"), ("Restaurante Sabor Mineiro", "Belo Horizonte/MG"),
        ("Bar do Zé Boteco", "Rio de Janeiro/RJ"), ("Hamburgueria Brasa 21", "Curitiba/PR"),
        ("Cantina Nonna Rosa", "Campinas/SP"), ("Sushi Kaze", "Porto Alegre/RS"),
        ("Padaria Pão Dourado", "Goiânia/GO"), ("Churrascaria Gaúcha Fogo", "Florianópolis/SC"),
        ("Açaí da Praia", "Fortaleza/CE"), ("Bistrô Alecrim", "Recife/PE"),
        ("Lanchonete Ponto Certo", "Salvador/BA"), ("Cafeteria Grão Nobre", "Ribeirão Preto/SP"),
    ],
    "CSEmp": [
        ("Distribuidora Aliança Ltda", "Sorocaba/SP"), ("Casa das Tintas Ferreira", "Londrina/PR"),
        ("Material de Construção Alicerce", "Uberlândia/MG"), ("Comercial Bom Preço", "Natal/RN"),
        ("Auto Peças Turbo", "Joinville/SC"), ("Atacadão do Norte", "Belém/PA"),
        ("Moda Bella Confecções", "Maringá/PR"), ("Eletro Center Santos", "Santos/SP"),
        ("Farmácia Vida Plena", "Vitória/ES"), ("Papelaria Escolar Mix", "Juiz de Fora/MG"),
        ("Agropecuária Campo Verde", "Cuiabá/MT"),
    ],
    "CSEmite": [
        ("Transportadora Rota Sul", "Caxias do Sul/RS"), ("Contabilidade Exata", "Brasília/DF"),
        ("Clínica Odonto Sorriso", "São José dos Campos/SP"), ("TechFix Assistência", "Manaus/AM"),
        ("Escritório Lima Advogados", "São Paulo/SP"), ("Studio Foco Fotografia", "Niterói/RJ"),
        ("Marcos Silva MEI", "Campo Grande/MS"), ("Logística Expressa BR", "Guarulhos/SP"),
        ("Academia Corpo em Forma", "Aracaju/SE"), ("Consultoria Prisma", "Belo Horizonte/MG"),
        ("Ana Paula Design MEI", "João Pessoa/PB"),
    ],
}

METHODS = ["Pix", "Boleto", "Cartão"]

REPS = [
    ("Bruno Almeida", "São Paulo", 0.15, ["SP"]),
    ("Carlos Mendes", "Sudeste", 0.08, ["MG", "RJ", "ES"]),
    ("Juliana Rocha", "Sul", 0.10, ["PR", "SC", "RS"]),
    ("Rafael Lima", "Nordeste", 0.07, ["CE", "PE", "BA", "RN", "SE", "PB"]),
]

ACCOUNTANTS = [
    ("Horizonte Contabilidade", "Mariana Torres", "São Paulo/SP"),
    ("Balanço Certo Contadores", "Ricardo Nunes", "Curitiba/PR"),
    ("Prime Fiscal Assessoria", "Fernanda Dias", "Belo Horizonte/MG"),
    ("Nova Era Contábil", "Eduardo Pires", "Recife/PE"),
    ("Conta Fácil Escritório Contábil", "Luciana Martins", "Goiânia/GO"),
    ("Ativo & Passivo Contabilidade", "Gustavo Ribeiro", "Porto Alegre/RS"),
]


def add_months(d: date, n: int) -> tuple[int, int]:
    total = d.year * 12 + (d.month - 1) + n
    return total // 12, total % 12 + 1


def due_date(y: int, m: int, day: int) -> date:
    return date(y, m, min(day, calendar.monthrange(y, m)[1]))


def fake_cnpj(rng: random.Random) -> str:
    n = [rng.randint(0, 9) for _ in range(12)]
    s = "".join(map(str, n))
    return f"{s[:2]}.{s[2:5]}.{s[5:8]}/{s[8:12]}-{rng.randint(10, 99)}"


def slug(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name.lower()).encode("ascii", "ignore").decode()
    return "".join(c for c in plain.split()[0] + plain.split()[-1] if c.isalnum())


async def seed(force: bool = False) -> None:
    if not force and await db.clients.count_documents({}) > 0:
        return
    if force:  # only the manual `python seed.py` reset clears demo data
        for col in ("clients", "payments", "representatives", "accountants"):
            await db[col].delete_many({})

    rng = random.Random(42)
    today = date.fromisoformat(today_iso())
    clients: list[dict] = []
    payments: list[dict] = []
    reps = [{"id": str(uuid.uuid4()), "name": n, "region": r, "commission_rate": c,
             "email": f"{slug(n)}@cshub.com.br", "phone": f"(11) 9{rng.randint(1000, 9999)}-{rng.randint(1000, 9999)}", "ufs": ufs}
            for n, r, c, ufs in REPS]
    accs = [{"id": str(uuid.uuid4()), "name": n, "contact": ct, "city": city, "document": fake_cnpj(rng),
             "email": f"contato@{slug(n)}.com.br", "phone": f"({rng.randint(11, 99)}) 3{rng.randint(100, 999)}-{rng.randint(1000, 9999)}"}
            for n, ct, city in ACCOUNTANTS]

    for system, names in NAMES.items():
        for i, (name, city) in enumerate(names):
            plan, amount = rng.choice(PLANS[system])
            months_ago = rng.randint(1, 16)
            cy, cm = add_months(today, -months_ago)
            created = date(cy, cm, rng.randint(1, 28))
            day = rng.choice([1, 1, 5, 10, 15, 20, 25])
            method = rng.choice(METHODS)
            status = "ativo"
            canceled_at = None
            if i % 8 == 5 and months_ago > 3:
                status = "cancelado"
                k = rng.randint(1, min(months_ago - 1, 8))
                y, m = add_months(today, -k)
                canceled_at = date(y, m, rng.randint(1, 28))
            elif i % 6 == 2:
                status = "atrasado"

            cid = str(uuid.uuid4())
            dues: list[tuple[str, date]] = []
            for k in range(months_ago, -1, -1):
                y, m = add_months(today, -k)
                d = due_date(y, m, day)
                if d < created:
                    continue
                if canceled_at and d > canceled_at:
                    break
                dues.append((f"{y:04d}-{m:02d}", d))

            past = [d for _, d in dues if d < today]
            late_n = min(rng.randint(1, 3), len(past)) if status == "atrasado" else 0
            if status == "atrasado" and late_n == 0:
                status = "ativo"
            late_from = past[-late_n] if late_n else None

            for ref, d in dues:
                if d >= today:
                    pstatus, paid = "pendente", None
                elif late_from and d >= late_from:
                    pstatus, paid = "atrasado", None
                else:
                    pstatus = "pago"
                    paid = min(today, d + timedelta(days=rng.randint(-4, 3))).isoformat()
                payments.append({
                    "id": str(uuid.uuid4()), "client_id": cid, "client_name": name, "system": system,
                    "plan": plan, "amount": amount, "reference": ref, "due_date": d.isoformat(),
                    "paid_at": paid, "method": method, "status": pstatus,
                })

            clients.append({
                "id": cid, "name": name, "document": fake_cnpj(rng),
                "email": f"financeiro@{slug(name)}.com.br",
                "phone": f"({rng.randint(11, 99)}) 9{rng.randint(1000, 9999)}-{rng.randint(1000, 9999)}",
                "city": city, "system": system, "plan": plan, "amount": amount, "due_day": day,
                "method": method, "status": status, "created_at": created.isoformat(),
                "canceled_at": canceled_at.isoformat() if canceled_at else None,
                "rep_id": None if rng.random() < 0.18 else next((r["id"] for r in reps if city[-2:] in r["ufs"]), None),
                "accountant_id": rng.choice(accs)["id"] if rng.random() < 0.85 else None,
                "internal": False,
                "trial": False,
                "valid_until": (next((d for _, d in dues if d >= today), None) or (late_from or today)).isoformat()
                if status != "cancelado" else canceled_at.isoformat(),
            })

    # special accounts: 2 internal + 2 free trial (no payments)
    for c in clients[3:5]:
        c["internal"] = True
    for c in clients[15:17]:
        c["trial"] = True
        c["status"] = "ativo"
    special = {c["id"] for c in clients if c.get("internal") or c.get("trial")}
    payments = [p for p in payments if p["client_id"] not in special]
    # what came in: origin, method and net amount
    for p in payments:
        if p["status"] != "pago":
            continue
        r = rng.random()
        if r < 0.45:
            p["origin"] = "mercado_pago"
            p["method"] = rng.choice(["Cartão", "Pix"])
            fee = 0.0499 if p["method"] == "Cartão" else 0.0099
            p["net_amount"] = round(p["amount"] * (1 - fee), 2) if rng.random() < 0.8 else None
        elif r < 0.8:
            p["origin"], p["method"], p["net_amount"] = "boleto_auto", "Boleto", None
        else:
            p["origin"] = "manual"
            p["method"] = rng.choice(["Pix", "Dinheiro", "Transferência"])
            p["net_amount"] = p["amount"]
            p["posted_by"] = rng.choice(["Felipe", "Administrador"])
            p["note"] = "Lançado na ficha"
    for r in reps:
        r.pop("ufs")
    await db.representatives.insert_many(reps)
    await db.accountants.insert_many(accs)
    await db.clients.insert_many(clients)
    await db.payments.insert_many(payments)
