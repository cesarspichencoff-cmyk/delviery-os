-- Revisão 09/12-ak — usuários do restaurante (César, 09/12/2026 ~23h40, no chat): "para entrar no sistema tem que o usuário
-- [e-mail do atendimento], mas para entrar dentro dos módulos precisa do usuário e senha que eu crio"; "que os usuários só
-- funcionem local"; Cinthia, Binho e César seguem por e-mail, remoto. Decisões (mesma conversa): aparelho vinculado, só a
-- gestão cria, só o César administra, senha provisória trocada no primeiro acesso.
-- Defesa em profundidade: toda mudança vem em lote com um evento de auditoria IMEDIATAMENTE antes (o último id), e o evento
-- de administração só vale com o César como ator. Senha nunca em texto: só PBKDF2 (com chave do servidor) e sal.
CREATE TABLE IF NOT EXISTS local_config(chave TEXT PRIMARY KEY CHECK(chave='exigir'),valor INTEGER NOT NULL CHECK(valor IN (0,1)));
INSERT OR IGNORE INTO local_config(chave,valor) VALUES('exigir',0);
CREATE TABLE IF NOT EXISTS local_eventos(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 ator TEXT NOT NULL,
 acao TEXT NOT NULL CHECK(acao IN ('ligar','desligar','criar','senha','desativar','reativar','encerrar','mostrar','retirar','padrao','codigo','revogar','vincular','entrar','trocar','sair')),
 alvo TEXT,
 detalhe TEXT,
 em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS local_usuarios(
 username TEXT PRIMARY KEY CHECK(length(username) BETWEEN 2 AND 24 AND username GLOB '[a-z]*' AND username NOT GLOB '*[^a-z0-9-]*'),
 perfil TEXT NOT NULL CHECK(perfil IN ('delivery','salao','sushi','bar')),
 status TEXT NOT NULL CHECK(status IN ('ativo','bloqueado')),
 senha_hash TEXT NOT NULL CHECK(length(senha_hash)=64 AND senha_hash NOT GLOB '*[^0-9a-f]*'),
 senha_sal TEXT NOT NULL CHECK(length(senha_sal)=32 AND senha_sal NOT GLOB '*[^0-9a-f]*'),
 senha_iter INTEGER NOT NULL CHECK(senha_iter BETWEEN 20000 AND 100000),
 provisoria INTEGER NOT NULL CHECK(provisoria IN (0,1)),
 versao INTEGER NOT NULL CHECK(versao>0),
 criado_em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS local_modulos(
 username TEXT NOT NULL REFERENCES local_usuarios(username),
 modulo TEXT NOT NULL CHECK(modulo IN ('delivery-os','entregas','salao','previsoes','tata-os','academia','reservas','avaliacoes','equipe')),
 estado TEXT NOT NULL CHECK(estado IN ('mostrar','retirar')),
 PRIMARY KEY(username,modulo)
);
CREATE TABLE IF NOT EXISTS local_aparelhos(
 id TEXT PRIMARY KEY CHECK(length(id)=64 AND id NOT GLOB '*[^0-9a-f]*'),
 nome TEXT NOT NULL CHECK(length(nome) BETWEEN 1 AND 40),
 status TEXT NOT NULL CHECK(status IN ('ativo','revogado')),
 criado_em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS local_codigos(
 hash TEXT PRIMARY KEY CHECK(length(hash)=64),
 nome TEXT NOT NULL CHECK(length(nome) BETWEEN 1 AND 40),
 expira_em INTEGER NOT NULL,
 usado INTEGER NOT NULL DEFAULT 0 CHECK(usado IN (0,1))
);
CREATE TABLE IF NOT EXISTS local_sessoes(
 sessao TEXT PRIMARY KEY CHECK(length(sessao)=64),
 username TEXT NOT NULL REFERENCES local_usuarios(username),
 aparelho TEXT NOT NULL REFERENCES local_aparelhos(id),
 versao INTEGER NOT NULL,
 expira_em INTEGER NOT NULL,
 criado_em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS local_tentativas(chave TEXT PRIMARY KEY,janela INTEGER NOT NULL,n INTEGER NOT NULL CHECK(n BETWEEN 1 AND 100000));

-- Auditoria: só acrescenta.
CREATE TRIGGER IF NOT EXISTS local_eventos_sem_alterar BEFORE UPDATE ON local_eventos BEGIN SELECT RAISE(ABORT,'append-only'); END;
CREATE TRIGGER IF NOT EXISTS local_eventos_sem_apagar BEFORE DELETE ON local_eventos BEGIN SELECT RAISE(ABORT,'append-only'); END;
-- Administração: só o César (o e-mail da conta cesar, gerência individual ativa).
CREATE TRIGGER IF NOT EXISTS local_eventos_guarda BEFORE INSERT ON local_eventos BEGIN
 SELECT CASE WHEN NEW.acao IN ('ligar','desligar','criar','senha','desativar','reativar','encerrar','mostrar','retirar','padrao','codigo','revogar')
  AND NOT EXISTS(SELECT 1 FROM accounts WHERE username='cesar' AND sector='gerencia' AND kind='individual' AND status='active' AND email=NEW.ator) THEN RAISE(ABORT,'ator') END;
 SELECT CASE WHEN NEW.acao IN ('vincular','entrar','trocar','sair') AND NEW.ator NOT GLOB 'local:*' THEN RAISE(ABORT,'ator') END;
END;
-- Cada mudança precisa do evento certo logo antes, no mesmo lote.
CREATE TRIGGER IF NOT EXISTS local_config_guarda BEFORE UPDATE ON local_config BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao=CASE NEW.valor WHEN 1 THEN 'ligar' ELSE 'desligar' END) THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_usuarios_cria BEFORE INSERT ON local_usuarios BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao='criar' AND alvo=NEW.username) OR NEW.status!='ativo' OR NEW.provisoria!=1 OR NEW.versao!=1 THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_usuarios_muda BEFORE UPDATE ON local_usuarios BEGIN
 SELECT CASE WHEN NEW.username!=OLD.username OR NEW.criado_em!=OLD.criado_em OR NEW.perfil!=OLD.perfil THEN RAISE(ABORT,'campos') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM local_eventos e WHERE e.id=(SELECT max(id) FROM local_eventos) AND e.alvo=NEW.username AND (
   (e.acao='senha' AND NEW.provisoria=1 AND NEW.versao=OLD.versao+1 AND NEW.status=OLD.status)
   OR (e.acao='trocar' AND e.ator='local:'||NEW.username AND OLD.status='ativo' AND NEW.status='ativo' AND NEW.provisoria=0 AND NEW.versao=OLD.versao+1)
   OR (e.acao='desativar' AND OLD.status='ativo' AND NEW.status='bloqueado' AND NEW.versao=OLD.versao+1 AND NEW.senha_hash=OLD.senha_hash)
   OR (e.acao='reativar' AND OLD.status='bloqueado' AND NEW.status='ativo' AND NEW.versao=OLD.versao+1 AND NEW.senha_hash=OLD.senha_hash)
   OR (e.acao='encerrar' AND NEW.status=OLD.status AND NEW.versao=OLD.versao+1 AND NEW.senha_hash=OLD.senha_hash AND NEW.provisoria=OLD.provisoria)
 )) THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_usuarios_sem_apagar BEFORE DELETE ON local_usuarios BEGIN SELECT RAISE(ABORT,'sem-apagar'); END;
CREATE TRIGGER IF NOT EXISTS local_modulos_poe BEFORE INSERT ON local_modulos BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao=NEW.estado AND alvo=NEW.username AND detalhe=NEW.modulo) THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_modulos_muda BEFORE UPDATE ON local_modulos BEGIN
 SELECT CASE WHEN NEW.username!=OLD.username OR NEW.modulo!=OLD.modulo OR NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao=NEW.estado AND alvo=NEW.username AND detalhe=NEW.modulo) THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_modulos_tira BEFORE DELETE ON local_modulos BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao='padrao' AND alvo=OLD.username) THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_codigos_cria BEFORE INSERT ON local_codigos BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao='codigo' AND detalhe=NEW.nome) OR NEW.usado!=0 THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_codigos_usa BEFORE UPDATE ON local_codigos BEGIN
 SELECT CASE WHEN NEW.hash!=OLD.hash OR NEW.nome!=OLD.nome OR NEW.expira_em!=OLD.expira_em OR OLD.usado!=0 OR NEW.usado!=1
  OR NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao='vincular' AND detalhe=OLD.nome) THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_aparelhos_cria BEFORE INSERT ON local_aparelhos BEGIN
 SELECT CASE WHEN NEW.status!='ativo' OR NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao='vincular' AND detalhe=NEW.nome)
  OR NOT EXISTS(SELECT 1 FROM local_codigos WHERE nome=NEW.nome AND usado=1) THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_aparelhos_muda BEFORE UPDATE ON local_aparelhos BEGIN
 SELECT CASE WHEN NEW.id!=OLD.id OR NEW.nome!=OLD.nome OR NEW.criado_em!=OLD.criado_em OR OLD.status!='ativo' OR NEW.status!='revogado'
  OR NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao='revogar' AND alvo=OLD.id) THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_aparelhos_sem_apagar BEFORE DELETE ON local_aparelhos BEGIN SELECT RAISE(ABORT,'sem-apagar'); END;
CREATE TRIGGER IF NOT EXISTS local_sessoes_cria BEFORE INSERT ON local_sessoes BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM local_eventos WHERE id=(SELECT max(id) FROM local_eventos) AND acao IN ('entrar','trocar') AND alvo=NEW.username)
  OR NOT EXISTS(SELECT 1 FROM local_usuarios WHERE username=NEW.username AND status='ativo' AND versao=NEW.versao)
  OR NOT EXISTS(SELECT 1 FROM local_aparelhos WHERE id=NEW.aparelho AND status='ativo') THEN RAISE(ABORT,'evento') END;
END;
CREATE TRIGGER IF NOT EXISTS local_sessoes_sem_alterar BEFORE UPDATE ON local_sessoes BEGIN SELECT RAISE(ABORT,'sessao'); END;
