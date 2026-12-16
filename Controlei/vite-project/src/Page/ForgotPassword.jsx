import React, { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import './CreateAccount.css';
import { FiEyeOff, FiEye  } from "react-icons/fi";
import { resetPasswordUser } from '../services/api';

const ForgotPassword = () => {

  const navigate = useNavigate(); //Estado para redirecionar para a página de login
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [formDataPassword, setFormDataPassword] = useState({ //mensagemd e nova senha
    newPassword: '',
    confirmNewPassword: '',
  });
  const [showPassword, setShowPassword] = useState({ //mensagem de confirmação de senha
    new: false,
    confirm: false
  });
  const [status, setStatus] = useState({ //mensagem de sucesso ou erro
    error: '',
    success: ''
  });

  const handleResetPassword = async (e) => { 
    e.preventDefault();
    //validações dos campos
    if (!token) {
      setStatus({ error: 'Token inválido ou ausente.', success: '' });
      return;
    }
    if (!formDataPassword.newPassword || !formDataPassword.confirmNewPassword) {
      setStatus({ error: 'Preencha todos os campos.', success: '' });
      return;
    }
    if (formDataPassword.newPassword !== formDataPassword.confirmNewPassword) {
      setStatus({ error: 'As senhas não coincidem.', success: '' });
      return;
    }

    try {
      await resetPasswordUser({
        token: token,
        password: formDataPassword.newPassword,
      });
      setStatus({ error: '', success: 'Senha redefinida com sucesso!' });
      alert('Sua senha foi redefinida! Você será redirecionado para o login.');

      setTimeout(() => {
        navigate('/'); 
      }, 1500) //redireciona para a página de login após 1,5 segundos

    } catch (error) {
      setStatus({ error: error.message || 'Erro ao redefinir senha.', success: '' });
    }
  };

  return (
    <div className='fundo-create-account'>
     <img src="/fundo-dark-blue.jpg" alt="fundo" className='imagem-fundo' />'
    
    <div className='overlay-create'></div>
    <form className="login" onSubmit={handleResetPassword}>
      <h1>Esqueci Minha Senha</h1>
      <p>Preencha os dados abaixo para redefinir sua senha:</p>

      {status.error && <p style={{ color: 'red' }}>{status.error}</p>}
      {status.success && <p style={{ color: 'green' }}>{status.success}</p>}

      {/* Campo de Nova Senha */}
      <div className="senha-container">
        <input
          type={showPassword? 'text' : 'password'} 
          placeholder="Nova Senha" className="input-style" value={formDataPassword.newPassword} 
          onChange={(e) => setFormDataPassword({...formDataPassword, newPassword: e.target.value})}
        />
        <span
            className='toggle-senha'
            onClick={()=> setShowPassword(!showPassword)}
            >
                {showPassword ? <FiEye /> : <FiEyeOff />}
                </span> 
      </div>

      {/* Campo de Confirmar Nova Senha */ }
      <div className="senha-container">
        <input
          type={showPassword.confirm?'text' : 'password'}
          placeholder="Confirmar Nova Senha" className="input-style" value={formDataPassword.confirmNewPassword}
          onChange={(e) => setFormDataPassword({...formDataPassword, confirmNewPassword: e.target.value})}
        />
         <span
          className="toggle-senha"
          onClick={() => setShowPassword({...showPassword, confirm: !showPassword.confirm})}
        >
          {showPassword.confirm ? <FiEye /> : <FiEyeOff />}
        </span>
      </div>

      <button className="botaoLogin" type="submit">
        Redefinir Senha
      </button>
    <br/>

      <Link to="/">Voltar para Login</Link>
    </form>
    </div>
    
  );
};

export default ForgotPassword;
