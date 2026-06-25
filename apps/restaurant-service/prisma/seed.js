const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const legacySeedRestaurantIds = [
  'seed-restaurant-pho-1979',
  'seed-restaurant-bun-cha-hanoi',
  'seed-restaurant-com-tam-saigon',
  'seed-restaurant-pizza-forno',
];

const restaurants = [
  {
    id: 'd1beac85-5329-47db-9029-ced5cb32d868',
    name: 'Pho 1979',
    address: '12 Ly Quoc Su, Hoan Kiem, Ha Noi',
    phone: '024 1979 1979',
    menus: [
      {
        id: '1904973b-7a0e-4e3d-ba49-c88b4c0aca4d',
        name: 'Menu chinh',
        items: [
          {
            id: 'd2e1b988-0b57-4b6b-a968-d800b8988ab0',
            name: 'Pho bo tai',
            description: 'Pho bo tai mem, nuoc dung trong va thom.',
            priceMinor: 55000,
          },
          {
            id: '1483114d-66c0-495c-96b1-1adda05fce5b',
            name: 'Pho bo chin',
            description: 'Thit bo chin mem, an kem hanh mui.',
            priceMinor: 59000,
          },
          {
            id: 'b087fce0-1257-421f-8719-600b26ac8f37',
            name: 'Pho ga ta',
            description: 'Ga ta xe, la chanh va nuoc dung thanh.',
            priceMinor: 52000,
          },
          {
            id: '6ca74467-e7d1-4316-a4c8-3366377cbed5',
            name: 'Quay nong',
            description: 'Quay gion dung kem pho.',
            priceMinor: 12000,
          },
        ],
      },
    ],
  },
  {
    id: '355ecaf8-4a92-4bee-9793-3d0382bad063',
    name: 'Bun Cha Ha Noi',
    address: '24 Hang Manh, Hoan Kiem, Ha Noi',
    phone: '024 2468 1357',
    menus: [
      {
        id: 'f798a06b-5ebe-4972-a67e-15ae7f2ca578',
        name: 'Bun cha & nem',
        items: [
          {
            id: '8e3e8fd3-24d9-467c-a436-e2a96a444bed',
            name: 'Bun cha dac biet',
            description: 'Cha mieng, cha vien, bun tuoi va rau song.',
            priceMinor: 65000,
          },
          {
            id: '850cc46b-42d9-498c-af06-7ea8d292cdef',
            name: 'Bun cha nem cua be',
            description: 'Suat bun cha kem nem cua be hai phong.',
            priceMinor: 79000,
          },
          {
            id: 'fdebab69-60f0-414e-83e3-f8508a05ca47',
            name: 'Nem cua be',
            description: 'Nem cua be chien gion, nuoc cham chua ngot.',
            priceMinor: 38000,
          },
          {
            id: 'e60d6122-6f9a-4fc6-8ed6-5cd249c382b4',
            name: 'Tra quat',
            description: 'Tra quat mat lanh.',
            priceMinor: 15000,
          },
        ],
      },
    ],
  },
  {
    id: '83437107-7bd1-4821-a0cb-f92ff779dee2',
    name: 'Com Tam Sai Gon',
    address: '88 Nguyen Trai, District 1, Ho Chi Minh City',
    phone: '028 8888 2026',
    menus: [
      {
        id: 'e9d8adc4-8744-42d2-bdd6-04ad8e4dc9b6',
        name: 'Com tam',
        items: [
          {
            id: 'c97709dd-eec5-4133-92b4-bdaac85e68e3',
            name: 'Com tam suon bi cha',
            description: 'Suon nuong, bi, cha trung va nuoc mam keo.',
            priceMinor: 68000,
          },
          {
            id: '5f542344-596d-4d01-9469-e53afc6bf9e3',
            name: 'Com tam suon op la',
            description: 'Suon nuong than hoa, trung op la, do chua.',
            priceMinor: 62000,
          },
          {
            id: '5babf31b-eece-4a08-a23b-1b3dcd1a4a73',
            name: 'Canh kho qua',
            description: 'Canh kho qua nhoi thit phan nho.',
            priceMinor: 28000,
          },
          {
            id: '4ee9c0fe-d729-410f-a482-d4ea11b39f91',
            name: 'Sua dau nanh',
            description: 'Sua dau nanh tuoi.',
            priceMinor: 18000,
          },
        ],
      },
    ],
  },
  {
    id: 'dd29e2ba-29cf-4414-92b6-6045cad29ae9',
    name: 'Pizza Forno',
    address: '7 Thao Dien, Thu Duc, Ho Chi Minh City',
    phone: '028 7000 7000',
    menus: [
      {
        id: '8738ca6a-85d0-4ede-b033-08da957086ea',
        name: 'Pizza & pasta',
        items: [
          {
            id: 'da83817e-bc14-4eb8-b2cf-6b189db94cb5',
            name: 'Pizza Margherita',
            description: 'Ca chua, mozzarella, basil va dau olive.',
            priceMinor: 129000,
          },
          {
            id: 'c67898f4-899f-46ef-a3e1-2e13697da5a1',
            name: 'Pizza Pepperoni',
            description: 'Pepperoni cay nhe, pho mai mozzarella.',
            priceMinor: 149000,
          },
          {
            id: '657777ae-8bd4-43f1-9866-bd2a7d0b4a42',
            name: 'Spaghetti Carbonara',
            description: 'Kem trung, thit xong khoi va parmesan.',
            priceMinor: 119000,
          },
          {
            id: 'cb5aa8bb-e9d0-4e2f-82de-850f14c62c5f',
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
  await prisma.restaurant.deleteMany({
    where: { id: { in: legacySeedRestaurantIds } },
  });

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
