import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Metal, Prisma, Purity } from '@prisma/client';
import { CreateBillDto, OldGoldEntryDto } from './dto/craete-bill.dto';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { SubscriptionService } from 'src/subscription/subscription.service';

function getDateFilter(period?: string): { gte?: Date } | undefined {
  if (!period || period.toUpperCase() === 'ALL') return undefined;

  const now = new Date();
  const p = period.toUpperCase();
  if (p === 'TODAY') {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { gte: startOfToday };
  }
  if (p === 'WEEK') {
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - 7);
    startOfWeek.setHours(0, 0, 0, 0);
    return { gte: startOfWeek };
  }
  if (p === 'MONTH') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { gte: startOfMonth };
  }
  return undefined;
}

@Injectable()
export class BillService {
    constructor (
        private prisma:PrismaService ,
        private subscriptionService:SubscriptionService
    ){}

  
    async create(dto:CreateBillDto, shopId:string, userId?: string){
        // 1. Guard against expired subscription plan
        await this.subscriptionService.assertActiveSubscription(shopId, 'generate official bills');

        // 2. Plan monthly bill count limit check
        const limit = await this.subscriptionService.checkLimit(shopId, 'max_invoices_per_month');

        if (limit !== null) {
            const startOfMonth = new Date();
            startOfMonth.setDate(1);
            startOfMonth.setHours(0, 0, 0, 0);

            const monthlyCount = await this.prisma.bill.count({
                where: { shop_id: shopId, created_at: { gte: startOfMonth } },
            });

            if (monthlyCount >= limit) {
                throw new ForbiddenException(
                    `Monthly bill limit (${limit}) reached. Please upgrade your plan.`,
                );
            }
        }

        //-------------------------------------

       let billCreatedAt = new Date();
       if (dto.bill_date) {
           const parsed = new Date(dto.bill_date);
           if (!isNaN(parsed.getTime())) {
               billCreatedAt = parsed;
           }
       }

       return await this.prisma.$transaction(async (tx)=>{
         // 1. Fetch shop invoice prefix
         const shopSetting = await tx.shopSetting.findUnique({
             where: { shop_id: shopId },
             select: { invoice_prefix: true },
         });
         const prefix = shopSetting?.invoice_prefix?.trim() || 'BILL-';

         // 2. Existing bill count 
         const count = await tx.bill.count({
             where:{shop_id:shopId}
         });
            
         const bill_number = `${prefix}${String(count+1).padStart(3,'0')}`;        
    
         const bill = await tx.bill.create({
            data:{
                shop_id:shopId,
                customer_id:dto.customer_id,
                bill_number,
                is_gst_bill:dto.is_gst_bill ?? false ,
                total_amount: dto.totalAmount,
                discount:dto.discount??0,
                notes:dto.notes,
                totalGST:dto.totalGST??0,
                payableAmount:dto.payableAmount,
                created_by_user_id: userId || null,
                created_at: billCreatedAt,
                billItem:{
                    create:dto.billItem.map(item=>({
                        purity: item.purity,
                        gross_weight: item.gross_weight,
                        net_weight: item.net_weight,
                        stone: item.stone,
                        metal: item.metal,
                        wastage: item.wastage,
                        rate: item.rate,
                        making_charge: item.making_charge,
                        amount: item.amount,
                        category: {
                            connect: { id: item.category_id }
                        }
                    }))
                },
                ...(dto.oldJewelItem?.length>0 && {
                    oldGoldEntry : {
                        create : dto.oldJewelItem.map(item=>({
                            shop_id : shopId ,
                            item_name : item.item_name,
                            purity :item.purity || ((item.item_name || '').toUpperCase().includes('SILVER') ? '999' : '22K'),
                            weight :item.weight ,
                            rate  :item.rate,
                            amount :item.amount
                        }))
                    }
                })
            },
            include:{
                billItem:true,
                customer:true
            }
         })
        
         // ledger out entry 
         await tx.inventoryStockEntry.createMany({
            data: dto.billItem.map((out: any) => ({
                    shop_id: shopId,
                    category_id: out.category_id,
                    type: "OUT",
                    weight: out.net_weight,
                    purity: out.purity || (out.metal === 'SILVER' ? Purity.S999 : Purity.K22),
                    stockType: "OWN",
                    reference: "BILL",
                    reference_id: bill_number,
                    created_by_user_id: userId || null,
                    created_at: billCreatedAt,
            }))
         })

         // ledger in entry for old gold / silver received in exchange
         const oldExchangeItems = (dto.oldJewelItem || []).filter((og) => Number(og.weight) > 0);
         if (oldExchangeItems.length > 0) {
            const categoryCache = new Map<Metal, string>();

            const getOldExchangeCategoryId = async (metal: Metal): Promise<string> => {
                const cached = categoryCache.get(metal);
                if (cached) return cached;

                const catName = metal === Metal.SILVER ? 'Old Silver' : 'Old Gold';
                let category = await tx.jewelleryCategory.findFirst({
                    where: {
                        shop_id: shopId,
                        metal,
                        name: { equals: catName, mode: 'insensitive' },
                    },
                    select: { id: true },
                });

                if (!category) {
                    category = await tx.jewelleryCategory.create({
                        data: {
                            shop_id: shopId,
                            name: catName,
                            metal,
                        },
                        select: { id: true },
                    });
                }

                categoryCache.set(metal, category.id);
                return category.id;
            };

            const normalizeOldMetalPurity = (rawPurity: string | undefined, isSilver: boolean): Purity => {
                const p = (rawPurity || '').toUpperCase().trim();
                if (isSilver) {
                    if (p.includes('925') || p.includes('92.5') || p.includes('STERLING')) return Purity.S925;
                    return Purity.S999;
                }
                if (p.includes('18') || p.includes('750')) return Purity.K18;
                if (p.includes('24') || p.includes('999') || p.includes('FINE')) return Purity.K24;
                return Purity.K22;
            };

            const stockInEntries: Prisma.InventoryStockEntryCreateManyInput[] = [];
            for (const og of oldExchangeItems) {
                const isSilver = (og.item_name || '').toUpperCase().includes('SILVER');
                const metal = isSilver ? Metal.SILVER : Metal.GOLD;
                const categoryId = await getOldExchangeCategoryId(metal);

                stockInEntries.push({
                    shop_id: shopId,
                    category_id: categoryId,
                    type: 'IN' as const,
                    weight: Number(og.weight),
                    purity: normalizeOldMetalPurity(og.purity, isSilver),
                    stockType: 'OWN' as const,
                    reference: 'BILL' as const,
                    reference_id: bill_number,
                    created_by_user_id: userId || null,
                    created_at: billCreatedAt,
                });
            }

            if (stockInEntries.length > 0) {
                await tx.inventoryStockEntry.createMany({ data: stockInEntries });
            }
         }

         // Entry Payment 
         await tx.billPaymentsEntry.create({
            data: {
                shop_id : shopId ,
                bill_id : bill.id,
                paid_amount :dto.paid_amount ,
                created_by_user_id: userId || null,
                created_at: billCreatedAt,
            }
         })

         return {id:bill.id, bill_number: bill.bill_number}
       })
    }

    async findOne(billId:string, shopId:string ){
        const bill = await this.prisma.bill.findFirst({
            where:{id:billId , shop_id:shopId},
            include:{
                billItem:{include:{category:{select:{name:true}}}},
                customer:true,
                created_by:{select:{id:true, name:true, role:true}},
                oldGoldEntry:true,
            }
        })
        return bill
    }
    
    async findBillDetaile(billId:string, shopId:string ){
        const bill = await this.prisma.bill.findFirst({
            where:{id:billId , shop_id:shopId},
            include:{
                billItem:{include:{category:{select:{name:true}}}},
                customer:{select:{
                    id:true,
                    name:true,
                    village:true,
                    address:true,
                    phone:true
                }},
                created_by:{select:{id:true, name:true, role:true, phone:true}},
                billPaymentsEntry:{
                    select:{
                        id:true , paid_amount:true , created_at:true,
                        created_by:{select:{id:true, name:true, role:true}}
                    }
                },
                oldGoldEntry:{select:{
                    id:true,
                    amount:true ,
                    item_name:true ,
                    purity:true,
                    rate:true ,
                    weight:true
                }}
            },
        })
        return bill
    }

    async findAll(search?: string, shopId?: string, page?: string | number, limit?: string | number, period?: string) {
        const pageNumber = Math.max(1, Number(page) || 1);
        const dataLimit = Math.max(1, Number(limit) || 10);
        const skip = (pageNumber - 1) * dataLimit;
        const take = dataLimit;

        const dateFilter = getDateFilter(period);
        const where: any = {
            shop_id: shopId,
            ...(dateFilter && { created_at: dateFilter }),
            ...(search && {
                OR: [
                    { customer: { name: { contains: search, mode: 'insensitive' } } },
                    { customer: { phone: { contains: search, mode: 'insensitive' } } },
                    { customer: { village: { contains: search, mode: 'insensitive' } } },
                    { bill_number: { contains: search, mode: 'insensitive' } },
                ],
            }),
        };

        const [totalCount, bills] = await Promise.all([
            this.prisma.bill.count({ where }),
            this.prisma.bill.findMany({
                where,
                include: {
                    billItem: {
                        include: { category: true },
                    },
                    customer: true,
                    billPaymentsEntry: true,
                    oldGoldEntry: true,
                    created_by: { select: { id: true, name: true, role: true } },
                },
                skip,
                take,
                orderBy: { created_at: 'desc' },
            }),
        ]);

        return {
            items: bills,
            total: totalCount,
            page: pageNumber,
            limit: dataLimit,
            totalPages: Math.ceil(totalCount / dataLimit),
        };
    }

    async AddPayment(billId:string , dto:any , shopId:string, userId?: string){
        return this.prisma.billPaymentsEntry.create({
            data:{
                shop_id:shopId,
                bill_id:billId,
                paid_amount: Number(dto.addPayment),
                created_by_user_id: userId || null,
            }
        })
    }

    async updateDate(billId: string, billDate: string, shopId: string) {
        const bill = await this.prisma.bill.findFirst({
            where: { id: billId, shop_id: shopId },
        });
        if (!bill) {
            throw new NotFoundException('Bill not found');
        }

        const parsedDate = new Date(billDate);
        if (isNaN(parsedDate.getTime())) {
            throw new BadRequestException('Invalid date format');
        }

        return await this.prisma.$transaction(async (tx) => {
            const updatedBill = await tx.bill.update({
                where: { id: billId },
                data: { created_at: parsedDate },
            });

            // Keep stock ledger reference aligned with invoice date
            await tx.inventoryStockEntry.updateMany({
                where: {
                    shop_id: shopId,
                    reference: 'BILL',
                    reference_id: bill.bill_number,
                },
                data: { created_at: parsedDate },
            });

            // Update first payment entry if present
            const firstPayment = await tx.billPaymentsEntry.findFirst({
                where: { bill_id: billId, shop_id: shopId },
                orderBy: { created_at: 'asc' },
            });
            if (firstPayment) {
                await tx.billPaymentsEntry.update({
                    where: { id: firstPayment.id },
                    data: { created_at: parsedDate },
                });
            }

            return updatedBill;
        });
    }
}
