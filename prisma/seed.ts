import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Starting database seed...");

  // Clear existing data to ensure idempotency
  await prisma.ticketComment.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.expenseAttachment.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.charge.deleteMany();
  await prisma.quota.deleteMany();
  await prisma.user.deleteMany();
  await prisma.unit.deleteMany();
  await prisma.condominium.deleteMany();

  // ====== CREATE CONDOMINIUM ======
  const condominium = await prisma.condominium.create({
    data: {
      name: "Vila da Harmonia",
      address: "Rua das Flores, 42, 1200-001 Lisboa",
      nif: "509988040",
      iban: "PT50002700051234567890154",
      fiscalYear: 2024,
      reserveFundPercentage: 10.0,
    },
  });

  console.log("Created condominium:", condominium.id);

  // ====== CREATE USERS ======
  const adminUser = await prisma.user.create({
    data: {
      condominiumId: condominium.id,
      email: "admin@test.condogest.local",
      name: "Carlos Ferreira",
      phone: "+351 21 123 4567",
      nif: "112233445",
      role: "ADMIN",
      locale: "pt",
      isActive: true,
    },
  });

  // Create 8 apartment/shop owners
  const ownerEmails = [
    "owner1@test.condogest.local",
    "owner2@test.condogest.local",
    "owner3@test.condogest.local",
    "owner4@test.condogest.local",
    "owner5@test.condogest.local",
    "owner6@test.condogest.local",
    "owner7@test.condogest.local",
    "owner8@test.condogest.local",
  ];

  const ownerNames = [
    "Maria Silva",
    "João Santos",
    "Ana Ferreira",
    "Paulo Costa",
    "Rita Oliveira",
    "Miguel Pereira",
    "Joana Mendes",
    "Roberto Dias",
  ];

  const owners = await Promise.all(
    ownerEmails.map((email, idx) =>
      prisma.user.create({
        data: {
          condominiumId: condominium.id,
          email,
          name: ownerNames[idx] || "Owner",
          phone: `+351 21 ${900 + idx} 1234`,
          nif: String(200000000 + idx * 1000),
          role: "OWNER",
          locale: "pt",
          isActive: true,
        },
      })
    )
  );

  // Create 2 tenants
  const tenant1 = await prisma.user.create({
    data: {
      condominiumId: condominium.id,
      email: "tenant1@test.condogest.local",
      name: "Laura Gomes",
      phone: "+351 21 987 6543",
      role: "TENANT",
      locale: "pt",
      isActive: true,
    },
  });

  const tenant2 = await prisma.user.create({
    data: {
      condominiumId: condominium.id,
      email: "tenant2@test.condogest.local",
      name: "Fernando Martins",
      phone: "+351 21 876 5432",
      role: "TENANT",
      locale: "pt",
      isActive: true,
    },
  });

  // Create 1 viewer
  await prisma.user.create({
    data: {
      condominiumId: condominium.id,
      email: "viewer@test.condogest.local",
      name: "Visitor Account",
      role: "VIEWER",
      locale: "pt",
      isActive: true,
    },
  });

  console.log("Created admin, 8 owners, 2 tenants, 1 viewer");

  // ====== CREATE UNITS ======
  // 8 apartments with permilage 100-120
  const apartments = await Promise.all(
    Array.from({ length: 8 }, async (_, idx) => {
      const floor = idx < 4 ? "1º" : "2º";
      const unitNum = (idx % 4) + 1;
      return prisma.unit.create({
        data: {
          condominiumId: condominium.id,
          identifier: `Apt-${floor}-${unitNum}`,
          type: "APARTMENT",
          floor,
          permilage: 110 + idx * 1, // 110-117
          area: 85 + idx * 5, // 85-130 sqm
          currentOwnerId: owners[idx]?.id,
          isActive: true,
        },
      });
    })
  );

  // 2 shops with permilage 85-90
  const shops = await Promise.all(
    Array.from({ length: 2 }, async (_, idx) => {
      return prisma.unit.create({
        data: {
          condominiumId: condominium.id,
          identifier: `Shop-${idx + 1}`,
          type: "SHOP",
          floor: "R/C",
          permilage: 85 + idx * 5, // 85-90
          area: 45 + idx * 10, // 45-55 sqm
          currentOwnerId: owners[6 + idx]?.id,
          isActive: true,
        },
      });
    })
  );

  // 1 garage with permilage 30
  const garage = await prisma.unit.create({
    data: {
      condominiumId: condominium.id,
      identifier: "Garage-1",
      type: "GARAGE",
      floor: "-1",
      permilage: 30,
      area: 15,
      currentOwnerId: owners[0]?.id,
      isActive: true,
    },
  });

  // 1 storage with permilage 20
  const storage = await prisma.unit.create({
    data: {
      condominiumId: condominium.id,
      identifier: "Storage-1",
      type: "STORAGE",
      floor: "-1",
      permilage: 20,
      area: 10,
      currentOwnerId: owners[1]?.id,
      isActive: true,
    },
  });

  const allUnits = [...apartments, ...shops, garage, storage];
  console.log(`Created 12 units (total permilage: ${allUnits.reduce((sum, u) => sum + Number(u.permilage), 0)})`);

  // Assign tenants to units
  await prisma.user.update({
    where: { id: tenant1.id },
    data: { tenantUnitId: apartments[0]?.id },
  });

  await prisma.user.update({
    where: { id: tenant2.id },
    data: { tenantUnitId: apartments[1]?.id },
  });

  console.log("Assigned tenants to units");

  // ====== CREATE QUOTAS AND CHARGES ======
  // 6 months of ordinary quotas (Jan-Jun 2024)
  const quotas = [];
  const charges = [];

  for (let month = 0; month < 6; month++) {
    const periodStart = new Date(2024, month, 1);
    const periodEnd = new Date(2024, month + 1, 0);
    const dueDate = new Date(2024, month + 1, 10);

    // Total monthly fee varies between 150-300
    const totalAmount = 200 + month * 10; // 200-250

    const quota = await prisma.quota.create({
      data: {
        condominiumId: condominium.id,
        type: "ORDINARY",
        description: `Ordinary Quota - ${periodStart.toLocaleString("pt-PT", { month: "long", year: "numeric" })}`,
        totalAmount,
        distributionMethod: "BY_PERMILAGE",
        periodStart,
        periodEnd,
        dueDate,
        isRecurring: true,
      },
    });

    quotas.push(quota);

    // Create charges for each unit (distributed by permilage)
    const totalPermilage = 1000; // Standard permilage total
    for (const unit of allUnits) {
      const charge = await prisma.charge.create({
        data: {
          condominiumId: condominium.id,
          quotaId: quota.id,
          unitId: unit.id,
          amount: (totalAmount * Number(unit.permilage)) / totalPermilage,
          status: "PENDING",
          dueDate,
        },
      });
      charges.push(charge);
    }
  }

  console.log(`Created 6 ordinary quotas with ${charges.length} charges`);

  // 1 extraordinary quota with equal distribution
  const extraordinaryQuota = await prisma.quota.create({
    data: {
      condominiumId: condominium.id,
      type: "EXTRAORDINARY",
      description: "Extraordinary Quota - Building Maintenance",
      totalAmount: 1200,
      distributionMethod: "EQUAL",
      periodStart: new Date(2024, 6, 1),
      periodEnd: new Date(2024, 6, 31),
      dueDate: new Date(2024, 8, 15),
      isRecurring: false,
    },
  });

  for (const unit of allUnits) {
    await prisma.charge.create({
      data: {
        condominiumId: condominium.id,
        quotaId: extraordinaryQuota.id,
        unitId: unit.id,
        amount: 1200 / allUnits.length, // Equal distribution
        status: "PENDING",
        dueDate: new Date(2024, 8, 15),
      },
    });
  }

  console.log("Created 1 extraordinary quota");

  // ====== CREATE PAYMENTS (70% coverage) ======
  const allCharges = await prisma.charge.findMany({
    where: { condominiumId: condominium.id },
  });

  let paymentCount = 0;
  for (let i = 0; i < allCharges.length; i++) {
    // Pay 70% of charges
    if (Math.random() < 0.7) {
      const charge = allCharges[i];
      if (!charge) continue;

      const statuses: Array<"PAID" | "PARTIAL" | "OVERDUE"> = ["PAID", "PARTIAL", "OVERDUE"];
      const status = statuses[Math.floor(Math.random() * statuses.length)];

      let paidAmount = Number(charge.amount);
      if (status === "PARTIAL") {
        paidAmount = paidAmount * (0.3 + Math.random() * 0.5); // 30-80% paid
      }

      const paymentDate = new Date(charge.dueDate);
      paymentDate.setDate(paymentDate.getDate() + (Math.random() < 0.5 ? 0 : 15)); // On time or 15 days late

      await prisma.payment.create({
        data: {
          condominiumId: condominium.id,
          chargeId: charge.id,
          unitId: charge.unitId,
          amount: paidAmount.toString(),
          method: ["TRANSFER", "MBWAY", "CHECK"][Math.floor(Math.random() * 3)] as
            | "TRANSFER"
            | "MBWAY"
            | "CHECK",
          paymentDate,
          registeredById: adminUser.id,
          receiptNumber: `REC-${i + 1}`,
        },
      });

      // Update charge status and paid amount
      await prisma.charge.update({
        where: { id: charge.id },
        data: {
          status,
          paidAmount,
          paidAt: paymentDate,
        },
      });

      paymentCount++;
    }
  }

  console.log(`Created ${paymentCount} payments (~70% coverage)`);

  // ====== CREATE EXPENSES ======
  const expenseCategories = [
    "MAINTENANCE",
    "CLEANING",
    "INSURANCE",
    "ELEVATOR",
    "UTILITIES",
    "ADMIN",
    "OTHER",
  ];

  const expenseDescriptions: Record<string, string[]> = {
    MAINTENANCE: [
      "Limpeza das escadas",
      "Manutenção elevador",
      "Reparação da vedação",
      "Pintura do corredor",
      "Reparação da porta de entrada",
    ],
    CLEANING: [
      "Limpeza geral do prédio",
      "Limpeza das janelas",
      "Desinfeção de áreas comuns",
    ],
    INSURANCE: [
      "Seguro do edifício - semestral",
      "Seguro de responsabilidade civil",
    ],
    ELEVATOR: [
      "Manutenção mensal do elevador",
      "Reparação emergencial do elevador",
      "Inspeção de segurança",
    ],
    UTILITIES: [
      "Água - caixa geral",
      "Energia elétrica - comum",
      "Gás natural - aquecimento",
    ],
    ADMIN: [
      "Honorários do administrador",
      "Despesas contabilísticas",
      "Seguro de responsabilidade do admin",
    ],
    OTHER: [
      "Pequenas reparações diversas",
      "Produtos de limpeza",
    ],
  };

  const expenseAmounts: Record<string, number[]> = {
    MAINTENANCE: [120, 200, 150, 180, 100],
    CLEANING: [300, 150, 80],
    INSURANCE: [450, 200],
    ELEVATOR: [95, 350, 150],
    UTILITIES: [120, 180, 95],
    ADMIN: [400, 80, 150],
    OTHER: [45, 30],
  };

  let expenseCount = 0;
  for (const category of expenseCategories) {
    const descriptions = expenseDescriptions[category] || [];
    const amounts = expenseAmounts[category] || [100];

    for (let i = 0; i < descriptions.length; i++) {
      const expenseDate = new Date(2024, Math.floor(Math.random() * 6), Math.floor(Math.random() * 28) + 1);
      const description = descriptions[i] || "Expense";
      const amount = amounts[i] || 100;

      await prisma.expense.create({
        data: {
          condominiumId: condominium.id,
          category: category as
            | "MAINTENANCE"
            | "CLEANING"
            | "INSURANCE"
            | "ELEVATOR"
            | "UTILITIES"
            | "ADMIN"
            | "OTHER",
          description: description,
          amount: amount.toString(),
          date: expenseDate,
          supplier: [
            "Empresa Limpeza",
            "Seguros Portugal",
            "Elevadores S.A.",
            "Água Liz",
            "Admin Services",
          ][Math.floor(Math.random() * 5)],
          invoiceNumber: `INV-${expenseCount + 1}`,
          registeredById: adminUser.id,
        },
      });
      expenseCount++;
    }
  }

  console.log(`Created ${expenseCount} expenses`);

  // ====== CREATE ANNOUNCEMENTS ======
  const announcements = [
    {
      type: "INFO" as const,
      title: "Assembleia Geral Ordinária",
      content:
        "Convocamos para a Assembleia Geral Ordinária no dia 15 de abril às 19h00 no salão de convívio.",
    },
    {
      type: "WARNING" as const,
      title: "Manutenção de Água",
      content:
        "Será realizada manutenção no sistema de distribuição de água no dia 5 de julho entre as 08:00 e 14:00.",
    },
    {
      type: "URGENT" as const,
      title: "Corte de Energia Programado",
      content:
        "Aviso urgente: Corte de energia no dia 10 de junho das 09:00 às 17:00 para reparação na caixa geral.",
    },
    {
      type: "MAINTENANCE" as const,
      title: "Inspeção de Segurança do Elevador",
      content:
        "Realizaremos inspeção de segurança do elevador nos dias 3 e 4 de julho. Poderão haver pequenos incómodos.",
    },
    {
      type: "INFO" as const,
      title: "Novo Sistema de Pagamentos Online",
      content:
        "Informamos que agora pode efetuar pagamentos das suas quotas através do novo portal online de condomínio.",
    },
  ];

  for (const announcement of announcements) {
    await prisma.announcement.create({
      data: {
        condominiumId: condominium.id,
        title: announcement.title,
        content: announcement.content,
        type: announcement.type,
        publishedAt: new Date(2024, Math.floor(Math.random() * 6), Math.floor(Math.random() * 28) + 1),
        expiresAt: new Date(2024, Math.floor(Math.random() * 8) + 4, 30), // Expiration in future
        authorId: adminUser.id,
        sendEmail: Math.random() < 0.5,
      },
    });
  }

  console.log(`Created ${announcements.length} announcements`);

  // ====== CREATE TICKETS ======
  const ticketCategories = ["PLUMBING", "ELECTRICAL", "STRUCTURAL", "NOISE", "COMMON_AREAS", "OTHER"];
  const ticketTitles: Record<string, string[]> = {
    PLUMBING: [
      "Torneira com gotejamento",
      "Cano entupido na cozinha",
      "Vazamento na casa de banho",
    ],
    ELECTRICAL: [
      "Luz da escada não funciona",
      "Tomada danificada",
      "Fiação exposta no corredor",
    ],
    STRUCTURAL: [
      "Rachaduras nas paredes",
      "Pintura descamada no teto",
      "Pequeno dano na fachada",
    ],
    NOISE: [
      "Barulho excessivo à noite",
      "Música alta durante o dia",
      "Obra sem aviso prévio",
    ],
    COMMON_AREAS: [
      "Lixo não recolhido",
      "Escadas sujas",
      "Iluminação fraca no hall",
    ],
    OTHER: [
      "Problema geral com facilidades",
      "Solicitação de manutenção especial",
    ],
  };

  const ticketDescriptions = {
    PLUMBING: [
      "Torneira da casa de banho do 1º andar está a gotejar constantemente.",
      "O cano da cozinha entupiu novamente. Já aconteceu 3 vezes este ano.",
      "Vazamento detectado sob a pia da cozinha no apartamento 2º andar.",
    ],
    ELECTRICAL: [
      "A lâmpada das escadas entre o 1º e 2º andar não acende.",
      "Tomada do corredor apresenta queimadura. Potencial risco de incêndio.",
      "Fiação exposta junto à porta de entrada. Risco de segurança.",
    ],
    STRUCTURAL: [
      "Rachaduras visíveis nas paredes da cave junto ao garagem.",
      "Pintura descamada no teto do corredor, especialmente perto das janelas.",
      "Pequeno dano na fachada frontal perto da janela do 1º andar.",
    ],
    NOISE: [
      "Barulho excessivo durante a noite vindo do apto 1º andar esquerda.",
      "Música toca a volume muito alto durante as horas de trabalho.",
      "Obra e barulho sem aviso prévio durante o fim de semana.",
    ],
    COMMON_AREAS: [
      "Lixo acumulado no saguão de entrada não foi recolhido.",
      "Escadas muito sujas, necessário limpeza profunda urgente.",
      "Iluminação deficiente no corredor central.",
    ],
    OTHER: [
      "Geral solicitação de inspeção de todas as facilidades comuns.",
      "Pedido de manutenção especial conforme levantado na assembleia.",
    ],
  };

  let ticketCount = 0;
  for (const category of ticketCategories) {
    const titles = ticketTitles[category as keyof typeof ticketTitles] || [];
    const descriptions = ticketDescriptions[category as keyof typeof ticketDescriptions] || [];

    for (let i = 0; i < Math.max(titles.length, 2); i++) {
      const title = titles[i % titles.length] || "Support Request";
      const description = descriptions[i % descriptions.length] || "User support needed";
      const priorities: Array<"LOW" | "MEDIUM" | "HIGH" | "URGENT"> = ["LOW", "MEDIUM", "HIGH", "URGENT"];
      const priority = priorities[Math.floor(Math.random() * priorities.length)];
      const statuses: Array<"OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED"> = [
        "OPEN",
        "IN_PROGRESS",
        "RESOLVED",
        "CLOSED",
      ];
      const status = statuses[Math.floor(Math.random() * statuses.length)];

      const reportedById = owners[Math.floor(Math.random() * owners.length)]?.id;
      if (!reportedById) continue;

      const ticket = await prisma.ticket.create({
        data: {
          condominiumId: condominium.id,
          reportedById,
          title,
          description,
          category: category as
            | "PLUMBING"
            | "ELECTRICAL"
            | "STRUCTURAL"
            | "NOISE"
            | "COMMON_AREAS"
            | "OTHER",
          priority,
          status,
          createdAt: new Date(2024, Math.floor(Math.random() * 6), Math.floor(Math.random() * 28) + 1),
        },
      });

      // Add 1-2 comments to some tickets
      if (Math.random() < 0.6) {
        const commenter = Math.random() < 0.5 ? adminUser : owners[0];
        if (!commenter) continue;

        const commentTexts = [
          "Vamos investigar este problema.",
          "Já foi atribuído um técnico para esta reparação.",
          "Problema resolvido com êxito.",
          "Aguardando resposta do fornecedor.",
          "Serão necessárias peças adicionais.",
        ];

        await prisma.ticketComment.create({
          data: {
            ticketId: ticket.id,
            authorId: commenter.id,
            content: commentTexts[Math.floor(Math.random() * commentTexts.length)] || "Comment",
          },
        });
      }

      ticketCount++;
    }
  }

  console.log(`Created ${ticketCount} tickets with comments`);

  console.log("Database seed completed successfully!");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
