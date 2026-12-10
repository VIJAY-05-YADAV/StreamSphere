import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
const prisma=new PrismaClient();
async function main(){
 const passwordHash=await bcrypt.hash('Password123!',10);
 const users=[
  ['admin@streamsphere.test','Stream Admin','ADMIN'],
  ['editor@streamsphere.test','Content Editor','EDITOR'],
  ['ops@streamsphere.test','Media Operations','MEDIA_OPS'],
  ['support@streamsphere.test','Subscription Support','SUPPORT'],
  ['viewer@streamsphere.test','Demo Viewer','VIEWER']
 ] as const;
 for(const [email,name,role] of users) await prisma.user.upsert({where:{email},update:{},create:{email,name,role,passwordHash}});
 type CatalogSeed = [
  title: string,
  description: string,
  category: string,
  genre: string,
  year: number,
  duration: number,
  isPremium: boolean,
  posterUrl: string
];
const catalog: CatalogSeed[] = [
  ['The Wild Planet','A cinematic journey through extraordinary landscapes.','Documentary','Nature',2024,48,false,'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=900'],
  ['Midnight Signal','A mysterious transmission changes everything.','Sci-Fi','Thriller',2025,112,true,'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=900'],
  ['Kitchen Stories','Chefs share the stories behind iconic dishes.','Lifestyle','Food',2024,36,false,'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=900'],
  ['Beyond the Court','The human stories behind elite sport.','Sports','Documentary',2025,54,true,'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=900'],
  ['City of Echoes','A detective returns to the city that made him.','Drama','Crime',2023,98,false,'https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=900'],
  ['Little Explorers','Big adventures for curious young minds.','Kids','Animation',2025,22,false,'https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?w=900']
 ];
 for(const [title,description,category,genre,year,duration,isPremium,posterUrl] of catalog){
  await prisma.content.upsert({where:{id:'seed-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-')},update:{},create:{id:'seed-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-'),title,description,category,genre,year,duration,isPremium,posterUrl,status:'PUBLISHED'}});
 }
 const viewer=await prisma.user.findUnique({where:{email:'viewer@streamsphere.test'}});
 if(viewer)await prisma.subscription.upsert({where:{userId:viewer.id},update:{},create:{userId:viewer.id,plan:'Premium',status:'ACTIVE',expiresAt:new Date(Date.now()+30*86400000)}});
}
main().finally(()=>prisma.$disconnect());
