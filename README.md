# Atlas 🏦

**Digital Banking Platform — Accounts, Transfers & Real-Time Compliance**

> A production-grade banking system with double-entry accounting, risk analysis engine, and comprehensive audit trail. Built for scalability with microservices architecture, OAuth2/Keycloak security, and Kafka event streaming.

---

## 🎯 O que é Atlas?

Atlas é uma plataforma de banca digital que permite:
- ✅ **Gestão de contas** - Criar e gerenciar contas bancárias
- 💳 **Transferências** - Transferir dinheiro entre contas com validação de risco
- 📊 **Extrato PDF** - Gerar extratos em PDF de movimentações
- 🔔 **Notificações** - Sistema de alertas em tempo real via eventos
- 📈 **Auditoria** - Log completo de todas as operações
- 🛡️ **Segurança** - OAuth2 com Keycloak, isolamento por IBAN

---

## 🏗️ Arquitetura

```
┌─────────────────────────────────────────────────────┐
│                   Web UI (React/TypeScript)          │
│                   Nginx + Vite                       │
└───────────────────┬─────────────────────────────────┘
                    │ HTTP(s)
        ┌───────────┴───────────┐
        │                       │
┌───────▼────────┐     ┌──────▼─────────┐
│  Core Service  │     │ Notifications  │
│  Spring Boot   │     │  Spring Boot   │
│  Port 8080     │     │  Port 8081     │
└────────┬───────┘     └────────┬───────┘
         │                      │
         └──────────┬───────────┘
                    │ Kafka Events
         ┌──────────▼──────────┐
         │   PostgreSQL 18     │
         │  (3 databases)      │
         └─────────────────────┘
         
┌─────────────────────────────────────┐
│  Keycloak (OAuth2/OIDC Auth)       │
│  Port 8090/auth                    │
└─────────────────────────────────────┘

┌──────────────────┐  ┌──────────────┐
│ Prometheus       │  │  Grafana     │
│ Port 9091        │  │  Port 3000   │
└──────────────────┘  └──────────────┘
```

**Microsserviços:**
- **Core**: Gestão de contas, transferências, razão contabilística
- **Notifications**: Sistema de notificações baseado em eventos Kafka
- **Web**: Frontend React com autenticação OAuth2

---

## 🌐 Demo Online

🚀 **[Atlas Demo · atlas-system-six.vercel.app](https://atlas-system-six.vercel.app)** — Demonstração ao vivo, sem servidor: o razão em partidas dobradas e as regras de risco rodam no navegador. Clique em **Entrar** (cliente ana) ou no ícone de perfis para entrar como bruno (cliente) ou helena (backoffice).

---

## 🚀 Quick Start

### Pré-requisitos
- Docker & Docker Compose
- Java 25+ (para desenvolvimento local)
- Node.js 20+ (para desenvolvimento web)

### 1️⃣ Clone & Setup

```bash
git clone https://github.com/dropeo/ZYP.git
cd atlas
```

### 2️⃣ Rodar com Docker Compose

```bash
docker-compose up -d
```

Aguarde ~1-2 min para todos os serviços ficarem prontos (healthchecks).

**Endpoints disponíveis:**
- 🌐 **Aplicação Web**: http://localhost:8090
- 🔐 **Keycloak (Auth)**: http://localhost:8090/auth
- 📊 **Grafana (Monitorização)**: http://localhost:3000
- 📈 **Prometheus**: http://localhost:9091

### 3️⃣ Login

**Credenciais de Demo:**
- **Ana** (Cliente): `ana` / `atlas2026`
- **Bruno** (Cliente): `bruno` / `atlas2026`
- **Carla** (Cliente): `carla` / `atlas2026`
- **Helena** (Backoffice): `helena` / `atlas2026`

---

## 🛠️ Desenvolvimento Local

### Backend (Core Service)

```bash
cd services/core
mvn spring-boot:run
```

Irá utilizar os serviços do `docker-compose` já rodando.

**API Docs**: http://localhost:8080/swagger-ui.html

### Frontend (Web)

```bash
cd web
npm install
npm run dev
```

Acesso: http://localhost:5173

**Testes:**
```bash
npm run test      # Unit tests (Vitest)
npm run e2e       # E2E tests (Playwright)
npm run lint      # ESLint
```

---

## 📦 Stack Tecnológico

**Backend:**
- Spring Boot 4.2.0
- Spring Security + OAuth2
- PostgreSQL 18
- Kafka (async events)
- Flyway (migrations)
- OpenPDF (PDF generation)

**Frontend:**
- React 19 + TypeScript
- Vite (build tool)
- React Router 8
- Vitest + Playwright (testing)
- ESLint

**Infra:**
- Docker & Docker Compose
- Keycloak (IAM)
- Prometheus (metrics)
- Grafana (dashboards)
- Nginx (reverse proxy)

---

## 📋 Features

### Reconciliação
- Cada transferência é registrada em partidas dobradas: o que sai de uma conta entra noutra.
- A reconciliação confirma que nenhum dinheiro foi criado nem perdido; corre a cada minuto e alimenta um alerta no Prometheus (no backoffice há o botão "Verificar agora").

### Gestão de Contas
- Criar contas com IBAN
- Verificação de IBAN (Modulo 97)
- Perfis de conta (Pessoal, Empresarial)
- Saldo em tempo real

### Transferências
- Validação de risco (máx. diário, horário, etc.)
- Suporte a beneficiários verificados
- Histórico de transferências
- Estados (Pendente, Concluída, Rejeitada)

### Notificações
- Alertas em tempo real
- Sistema de tópicos Kafka
- Histórico de notificações

### Auditoria & Compliance
- Log de todas as operações
- Rastreabilidade de usuários
- IBAN como isolamento de dados

---

## 🔧 Variáveis de Ambiente

```env
# Senhas (padrão = -local-only)
POSTGRES_PASSWORD=your-postgres-password
CORE_DB_PASSWORD=your-core-db-password
NOTIFICATIONS_DB_PASSWORD=your-notifications-password
KEYCLOAK_DB_PASSWORD=your-keycloak-password
KEYCLOAK_ADMIN_PASSWORD=your-keycloak-admin
GRAFANA_ADMIN_PASSWORD=your-grafana-password

# Configuração
PORT=8090                  # Porta principal (padrão: 8090)
DEMO_DATA=true             # Carregar dados de demo (padrão: true)
```

**Exemplo `.env` local:**
```bash
PORT=8090
DEMO_DATA=true
POSTGRES_PASSWORD=local-dev-only
```

---

## 📊 Monitorização

### Grafana Dashboard
- Acesso: http://localhost:3000
- **Dashboard padrão**: "Atlas" 
- **Métricas**: Latência, taxa de transferências, erros

### Prometheus
- Scrape config: `infra/prometheus/prometheus.yml`
- Alertas: `infra/prometheus/rules/atlas.yml`

---

## 🧪 Testes

**Backend (Integration Tests):**
```bash
cd services/core
mvn verify
```

**Frontend (Unit + E2E):**
```bash
cd web
npm run test         # Vitest
npm run e2e          # Playwright
```

---

## 🐛 Troubleshooting

### Serviços não iniciam
```bash
# Verificar logs
docker-compose logs -f [service-name]

# Restartar
docker-compose restart [service-name]
```

### Porta já em uso
```bash
# Mudar porta
PORT=9000 docker-compose up
```

### Keycloak não auth
- Aguardar 40+ segundos para startup completo
- Verificar: http://localhost:8090/auth/health

### Banco de dados corrompido
```bash
docker-compose down -v  # Remove volumes
docker-compose up       # Recria com schema limpo
```

---

## 📁 Estrutura do Projeto

```
atlas/
├── services/
│   ├── core/              # Serviço principal (contas, transferências)
│   └── notifications/     # Serviço de notificações
├── web/                   # Frontend React
├── deploy/
│   └── k8s/              # Manifests Kubernetes
├── infra/
│   ├── postgres/         # Init scripts
│   ├── keycloak/         # Realm config
│   ├── prometheus/       # Scrape config & alertas
│   └── grafana/          # Dashboards & provisioning
├── docker-compose.yml    # Ambiente local
└── README.md
```

---

## 🤝 Contribuindo

1. Fork o projeto
2. Crie uma branch (`git checkout -b feature/incrível`)
3. Commit (`git commit -m 'Add: incrível feature'`)
4. Push (`git push origin feature/incrível`)
5. Abra um Pull Request

---

## 📄 Licença

MIT License - veja LICENSE para detalhes

---

## 👤 Autor

**dropeo** - [GitHub](https://github.com/dropeo) | [Email](mailto:dropeuff@gmail.com)

---

## 🚀 Roadmap

- [ ] API GraphQL
- [ ] Mobile app (Flutter)
- [ ] Integração com bancos reais (SEPA)
- [ ] Multi-currency
- [ ] Webhooks para eventos

---

**Feito com ❤️ | Atlas v1.0.0**
