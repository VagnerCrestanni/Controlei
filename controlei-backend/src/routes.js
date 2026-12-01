import fastify from 'fastify';
import { registerUser, loginUser,forgotPasswordUser, resetPasswordUser, createTransaction, listTransactions, summaryTransactions, transactionsHistory, 
    putTransaction, deleteTransaction, createGoal, listGoals, putGoal, deleteGoal} from './service.js';
import { authHook}  from './authHook.js';
import rateLimit from '@fastify/rate-limit';
import { config, z, ZodError } from 'zod';
import { request } from 'node:http';


export async function userRoutes(app) {

    app.post('/register', async (request, reply) => {   //rota para o registro de usuário
        // Validação dos dados usando Zod
        const registerSchema = z.object ({
            email: z.string().email('Email inválido'),
            password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres'),
            name: z.string(),
        })

        const validation = registerSchema.safeParse(request.body);

         if (!validation.success) { //pegamos a primeira mensagem de erro do Zod e devolvemos pro frontend
            const firstError = validation.error.issues[0].message;
            return reply.status(400).send({ error: firstError });
         }
        try { // se os dados não baterem com o formato esperado, o Zod vai lançar um erro
            const newUser = await registerUser(validation.data) //chama a função que sabe como salvar
            return reply.status(201).send(newUser) //devolve uma resposta pro frontend    
        } catch (error) {
            if (error instanceof Error) { //verifica se o erro é zod
                 return reply.status(400).send({ error: error.message })
                }
            return reply.status(500).send({ error: 'Erro interno do servidor' })
        }
    })


    await app.register ( rateLimit, {
    global: false, // desabilita o rate limit global
    })

    app.post('/login', {
        config: { //configurações de limite de tentatiivas de login
            rateLimit: {
                max: parseInt(process.env.LOGIN_MAX_ATTEMPTS) || 5, // máximo de 5 requisições
                timeWindow: parseInt(process.env.LOGIN_WINDOW_TIME) || 1800000, // por minuto

                errorResponseBuilder: (req, context) => { //mensagme de erro pérsonalizada
                    const minutesRemaining = Math.ceil(context.ttl / 1000 / 60);
                    return {
                        statusCode: 429,
                        error: `Você excedeu o limite de ${context.max} tentativas de login. Por favor, tente novamente em ${minutesRemaining} minutos.`
                    }
                }
             }
          }
        }, async (request, reply) => {  //rota para o login de usuário

        const loginSchema = z.object ({ 
            email: z.string().email('Email inválido'),
            password: z.string().min(1, 'Senha é obrigatória'),
        })

        const validation = loginSchema.safeParse(request.body);

        if (!validation.success) { //pegamos a primeira mensagem de erro do Zod e devolvemos pro frontend
            const firstError = validation.error.issues[0].message;
            return reply.status(400).send({ error: firstError });
         }
        try {
            const { email, password } = validation.data; //valida os dados que vieram do frontend
            const user = await loginUser(email, password) //chama a função que sabe como logar
            const token = await reply.jwtSign( //gera o token JWT
                {sub: user.id,
                name : user.name},
                {
                sign: { expiresIn: '2h' } //expira em 2 horas
                }
        )
            return reply.status(200).send({
                message: 'Login realizado com sucesso',
                token,
            })
        } catch (error) {
            if (error instanceof z.ZodError) { //
                return reply.status(400).send({ error: error.errors[0].message })
            }

        return reply.status(401).send({ error: error.message})
        }
    })

    //Rota para esqueci minha senha
    app.post ('/forgotPassword', {
        config: {
            rateLimit: {
                max: 5,
                timeWindow: '1 minute'
            }
        }
    },
        async (request, reply)=>{

        const forgotPasswordSchema = z.object ({
             email: z.string({ required_error: 'E-mail obrigatório' }).email('E-mail inválido'),
        })

        const validation = forgotPasswordSchema.safeParse(request.body);
        if (!validation.success) {
            const firstError = validation.error.issues[0].message;
            return reply.status(400).send({ error: firstError });
        }
        try {
            const { email } = validation.data;
            
            const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
            await forgotPasswordUser(email, frontendUrl);
            return reply.status(200).send({
                message: 'Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação.'
            })
        } catch (error) {
            console.error('Erro detalhado:', error); 
            return reply.status(500).send({ error: 'Erro ao processar solicitação.' });
        }
    } )

    //Função da rota para redefinir senha
        const resetPasswordSchema = z.object ({
            token: z.
            string({ required_error: 'O token é obrigatório' })
            .trim()
            .min(1, 'O token não pode estar vazio'),
            password: z.
            string({ required_error: 'A senha é obrigatória' })
            .min(6, 'A senha deve ter no mínimo 6 caracteres')
            .max(72, 'A senha deve ter no máximo 72 caracteres'),
        })
    //Rota para redefinir senha
    app.post ('/resetPassword', {
        config: {
            rateLimit: {
                max: 5,
                timeWindow: '1 minute'
            }
        }
    },
    async (request, reply) => {
        const validation = resetPasswordSchema.safeParse(request.body)
        if (!validation.success) {
            const firstError = validation.error.issues[0].message
            return reply.status(400).send({error: firstError})
        }
        try { 
            const { token, password } = resetPasswordSchema.parse(request.body)
            await resetPasswordUser ({token, password})
            return reply.status(200).send({
                message: 'Senha alterada com sucesso!'
            })
    } catch (error) {
         // Erro de validação do Zod
        if (error instanceof z.ZodError) {
            return reply.status(400).send({ error: error.message })
        }
        // Erros de negócio (ex: Token inválido ou expirado lançados pelo resetPasswordUser)
        if (error.message === 'Token inválido ou expirado.') {
            return reply.status(400).send({ message: error.message });
        }
        // Outros erros inesperados
        request.log.error(error)
         return reply.status(500).send({ message: 'Erro interno no servidor.' });
    }
  }
);
}

export async function transactionRoutes(app) {
    app.addHook ('onRequest', authHook) //adiciona o hook de autenticação para todas as rotas abaixo

    app.post('/transactions', async (request, reply) => {
        // Validação dos dados usando Zod
        const createTransactionSchema = z.object ({
            who: z.string(),
            company: z.string(),
            value: z.number(),
            date: z.coerce.date().transform((date)=> date.toISOString()),
            type: z.enum(['income', 'expense', 'investment']),
        })
        // 1. RECEBE - pega os dados que vieram do frontend
        let Transaction;
        try { // se os dados não baterem com o formato esperado, o Zod vai lançar um erro
            Transaction = createTransactionSchema.parse(request.body);
        } catch (error) {
            return reply.status(400).send({ error: error.errors })
        }
        const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT
        // 2. PREPARA - chama a função que sabe como salvar
         const newTransaction = await createTransaction({...Transaction, userId})
         // 3. ENTREGA - devolve uma resposta pro frontend
         return reply.status(201).send(newTransaction)
    })


    app.get('/transactions', async (request, reply) => { 
        // 1. PREPARA - chama a função que sabe como listar
        const userId = request.user.sub  //pega o id do usuário que está logado, que foi adicionado no token JWT
        const transactions = await listTransactions( userId, request.query.month, request.query.year )
        return reply.send(transactions)
    })


    app.get('/transactions/summary', async (request, reply) => {  
        // 1. PREPARA - chama a função que sabe como listar
        const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT     
        const summary = await summaryTransactions( userId, request.query.month, request.query.year )
        return reply.send(summary)
    })


    app.get('/transactions/history', async (request, reply) => {   
         // Rota para o Histórico financeiro
        const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT
        const history = await transactionsHistory (userId) 
        return reply.send (history)
    })


    app.put('/transactions/:id', async (request, reply) => {
        // Rota para editar uma transação
        const transactionUpdateSchema = z.object ({
            who: z.string(),
            company: z.string(),
            value: z.number(),
            date: z.coerce.date().transform((date)=> date.toISOString()).optional(),
            type: z.string(),
        })

        const updateParamsSchema = z.object({ //valida o id que vem na url
            id: z.string().uuid({message:'ID inválido'}),
        })
        try {
            const { id } = updateParamsSchema.parse(request.params) //valida o id que vem na url
            const transactionData = transactionUpdateSchema.parse(request.body) //valida os dados que vieram do frontend
            const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT
            const updatedTransaction = await putTransaction({  //chama a função que sabe como atualizar
                transactionId: id,
                userId,
                transactionData
            })
            return reply.status(200).send(updatedTransaction) //devolve uma resposta pro frontend
        
        }catch ( error ) {
            return reply.status(400).send({ error: error.errors || error.message })
        }

    }) 


    app.delete('/transactions/:id', async (request, reply) => {
        // Rota para deletar uma transação
        const deleteParamsSchema = z.object({
            id: z.string().uuid({message:'ID inválido'}),
        })
        try {
            const { id } = deleteParamsSchema.parse(request.params) //valida o id que vem na url
            const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT

            const response = await deleteTransaction(id, userId) //chama a função que sabe como deletar
            return reply.status(200).send(response) //devolve uma resposta pro frontend
        
        }catch ( error ) {
            return reply.status(400).send({ error: error.errors || error.message })
        }
    })
}


export async function goalRoutes(app) {
    app.addHook ('onRequest', authHook) //adiciona o hook de autenticação para todas as rotas abaixo

    app.post('/goals', async (request, reply) => { 
        // Validação dos dados usando Zod
        const createGoalSchema = z.object ({
            endDate: z.coerce.date().transform((date)=> date.toISOString()),
            value: z.number(),
            type: z.enum(['income', 'expense', 'investment']),
        })
        let goal;
        try { // se os dados não baterem com o formato esperado, o Zod vai lançar um erro
            goal = createGoalSchema.parse(request.body);
        } catch (error) {
            return reply.status(400).send({ error: error.errors })
        }

        const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT
        // 2. PREPARA - chama a função que sabe como salvar
        const newGoal = await createGoal({...goal, userId})
        // 3. ENTREGA - devolve uma resposta pro frontend
        return reply.status(201).send(newGoal)
        })


app.get('/goals', async (request, reply) => { // 1. PREPARA - chama a função que sabe como listar
    const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT

    const goals = await listGoals(userId)
    return reply.send(goals)
})


app.put('/goals/:id', async (request, reply) => {
    // Rota para editar uma meta
    const goalsUpdateSchema = z.object ({
        endDate: z.coerce.date().transform((date)=> date.toISOString()),
        value: z.number(),
        type: z.enum(['income', 'expense', 'investment']),
    })
    const updateParamsSchema = z.object({ //valida o id que vem na url
        id: z.string().uuid('ID inválido'),
    })
    let updatedGoal;
    try {
        const { id } = updateParamsSchema.parse(request.params) //valida o id que vem na url
        const goalData = goalsUpdateSchema.parse(request.body) //valida os dados que vieram do frontend
        const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT
        updatedGoal = await putGoal({ //chama a função que sabe como atualizar
            goalId: id,
            userId,
            goalData
        }) 
        return reply.status(200).send(updatedGoal) //devolve uma resposta pro frontend
    } catch (error) {
        return reply.status(400).send({ error: error.errors || error.message })
    }
  })


app.delete('/goals/:id', async (request, reply) => {
    // Rota para deletar uma meta
    const deleteParamsSchema = z.object({
        id: z.string().uuid('ID inválido'),
    })
    try {
        const { id } = deleteParamsSchema.parse(request.params) //valida o id que vem na url
        const userId = request.user.sub //pega o id do usuário que está logado, que foi adicionado no token JWT
        const response = await deleteGoal(id, userId) //chama a função que sabe como deletar
        return reply.status(200).send(response) //devolve uma resposta pro frontend
    } catch (error) {
        return reply.status(400).send({ error: error.errors || error.message })
    }
})

}