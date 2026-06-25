const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const restaurants = [
  {
    id: 'seed-restaurant-pho-1979',
    name: 'Pho 1979',
    address: '12 Ly Quoc Su, Hoan Kiem, Ha Noi',
    phone: '024 1979 1979',
    menus: [
      {
        id: 'seed-menu-pho-1979-main',
        name: 'Menu chinh',
        items: [
          {
            id: 'seed-item-pho-bo-tai',
            name: 'Pho bo tai',
            description: 'Pho bo tai mem, nuoc dung trong va thom.',
            priceMinor: 55000,
          },
          {
            id: 'seed-item-pho-bo-chin',
            name: 'Pho bo chin',
            description: 'Thit bo chin mem, an kem hanh mui.',
            priceMinor: 59000,
          },
          {
            id: 'seed-item-pho-ga',
            name: 'Pho ga ta',
            description: 'Ga ta xe, la chanh va nuoc dung thanh.',
            priceMinor: 52000,
          },
          {
            id: 'seed-item-quay-nong',
            name: 'Quay nong',
            description: 'Quay gion dung kem pho.',
            priceMinor: 12000,
          },
        ],
      },
    ],
  },
  {
    id: 'seed-restaurant-bun-cha-hanoi',
    name: 'Bun Cha Ha Noi',
    address: '24 Hang Manh, Hoan Kiem, Ha Noi',
    phone: '024 2468 1357',
    menus: [
      {
        id: 'seed-menu-bun-cha-main',
        name: 'Bun cha & nem',
        items: [
          {
            id: 'seed-item-bun-cha-dac-biet',
            name: 'Bun cha dac biet',
            description: 'Cha mieng, cha vien, bun tuoi va rau song.',
            priceMinor: 65000,
          },
          {
            id: 'seed-item-bun-cha-nem',
            name: 'Bun cha nem cua be',
            description: 'Suat bun cha kem nem cua be hai phong.',
            priceMinor: 79000,
          },
          {
            id: 'seed-item-nem-cua-be',
            name: 'Nem cua be',
            description: 'Nem cua be chien gion, nuoc cham chua ngot.',
            priceMinor: 38000,
          },
          {
            id: 'seed-item-tra-quat',
            name: 'Tra quat',
            description: 'Tra quat mat lanh.',
            priceMinor: 15000,
          },
        ],
      },
    ],
  },
  {
    id: 'seed-restaurant-com-tam-saigon',
    name: 'Com Tam Sai Gon',
    address: '88 Nguyen Trai, District 1, Ho Chi Minh City',
    phone: '028 8888 2026',
    menus: [
      {
        id: 'seed-menu-com-tam-main',
        name: 'Com tam',
        items: [
          {
            id: 'seed-item-com-tam-suon-bi-cha',
            name: 'Com tam suon bi cha',
            description: 'Suon nuong, bi, cha trung va nuoc mam keo.',
            priceMinor: 68000,
          },
          {
            id: 'seed-item-com-tam-suon-op-la',
            name: 'Com tam suon op la',
            description: 'Suon nuong than hoa, trung op la, do chua.',
            priceMinor: 62000,
          },
          {
            id: 'seed-item-canh-kho-qua',
            name: 'Canh kho qua',
            description: 'Canh kho qua nhoi thit phan nho.',
            priceMinor: 28000,
          },
          {
            id: 'seed-item-sua-dau-nanh',
            name: 'Sua dau nanh',
            description: 'Sua dau nanh tuoi.',
            priceMinor: 18000,
          },
        ],
      },
    ],
  },
  {
    id: 'seed-restaurant-pizza-forno',
    name: 'Pizza Forno',
    address: '7 Thao Dien, Thu Duc, Ho Chi Minh City',
    phone: '028 7000 7000',
    menus: [
      {
        id: 'seed-menu-pizza-forno-main',
        name: 'Pizza & pasta',
        items: [
          {
            id: 'seed-item-margherita',
            name: 'Pizza Margherita',
            description: 'Ca chua, mozzarella, basil va dau olive.',
            priceMinor: 129000,
          },
          {
            id: 'seed-item-pepperoni',
            name: 'Pizza Pepperoni',
            description: 'Pepperoni cay nhe, pho mai mozzarella.',
            priceMinor: 149000,
          },
          {
            id: 'seed-item-carbonara',
            name: 'Spaghetti Carbonara',
            description: 'Kem trung, thit xong khoi va parmesan.',
            priceMinor: 119000,
          },
          {
            id: 'seed-item-tiramisu',
            name: 'Tiramisu',
            description: 'Trang mieng ca phe va mascarpone.',
            priceMinor: 59000,
          },
        ],
      },
    ],
  },
];

async function main() {
  for (const restaurant of restaurants) {
    await prisma.restaurant.upsert({
      where: { id: restaurant.id },
      create: {
        id: restaurant.id,
        name: restaurant.name,
        address: restaurant.address,
        phone: restaurant.phone,
        isActive: true,
      },
      update: {
        name: restaurant.name,
        address: restaurant.address,
        phone: restaurant.phone,
        isActive: true,
      },
    });

    for (const menu of restaurant.menus) {
      await prisma.menu.upsert({
        where: { id: menu.id },
        create: {
          id: menu.id,
          restaurantId: restaurant.id,
          name: menu.name,
        },
        update: {
          restaurantId: restaurant.id,
          name: menu.name,
        },
      });

      for (const item of menu.items) {
        await prisma.menuItem.upsert({
          where: { id: item.id },
          create: {
            id: item.id,
            menuId: menu.id,
            name: item.name,
            description: item.description,
            priceMinor: item.priceMinor,
            isAvailable: true,
          },
          update: {
            menuId: menu.id,
            name: item.name,
            description: item.description,
            priceMinor: item.priceMinor,
            isAvailable: true,
          },
        });
      }
    }
  }

  console.log(`Seeded ${restaurants.length} restaurants with menus and items.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
