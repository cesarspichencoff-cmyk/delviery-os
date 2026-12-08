-- Revisão 08/12-w — gestão de usuários e acessos da TATÁ Central (missão de consolidação, César, 08/12/2026).
-- Só acrescenta: duas tabelas e quatro gatilhos, no mesmo D1 (delivery-os-itaim-access). Nenhuma tabela, gatilho ou
-- linha existente muda. O cadastro continua sendo `accounts`, com as mesmas restrições, e as sessões continuam sendo
-- `firebase_sessions`, com a mesma revogação por session_version que a n e a o já respeitam.
--
-- Toda mudança de acesso é um EVENTO (acesso_eventos, só acrescenta). O gatilho de guarda recusa o evento que não vier do
-- César (o mesmo teste do request_review_guard), que mirar a conta do dono ou que não fizer sentido. O gatilho de
-- aplicação faz a mudança na mesma transação: ou o evento e a mudança entram juntos, ou nenhum dos dois.
-- acesso_modulos guarda só o que o César mudou em relação ao padrão do perfil (mostrar/retirar); o padrão é o do código.

CREATE TABLE acesso_modulos(
 username TEXT NOT NULL REFERENCES accounts(username),
 modulo TEXT NOT NULL CHECK(modulo IN ('delivery-os','entregas','salao','previsoes','gestao','relatorios','tata-os','caixa','academia','reservas','avaliacoes','equipe')),
 estado TEXT NOT NULL CHECK(estado IN ('mostrar','retirar')),
 PRIMARY KEY(username,modulo)
);

CREATE TABLE acesso_eventos(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 ator TEXT NOT NULL,
 alvo TEXT NOT NULL,
 acao TEXT NOT NULL CHECK(acao IN ('criar','ativar','perfil','desativar','reativar','revogar','mostrar','retirar','padrao')),
 setor TEXT,
 tipo TEXT,
 email TEXT,
 modulo TEXT,
 em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TRIGGER acesso_eventos_guarda BEFORE INSERT ON acesso_eventos BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM accounts WHERE username='cesar' AND sector='gerencia' AND kind='individual' AND status='active' AND email=NEW.ator) THEN RAISE(ABORT,'ator') END;
 SELECT CASE WHEN NEW.alvo='cesar' THEN RAISE(ABORT,'dono') END;
 SELECT CASE WHEN NEW.acao='criar' AND (length(NEW.alvo) NOT BETWEEN 2 AND 24 OR NEW.alvo NOT GLOB '[a-z]*' OR NEW.alvo GLOB '*[^a-z0-9-]*' OR EXISTS(SELECT 1 FROM accounts WHERE username=NEW.alvo)) THEN RAISE(ABORT,'nome') END;
 SELECT CASE WHEN NEW.acao!='criar' AND NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.alvo) THEN RAISE(ABORT,'alvo') END;
 SELECT CASE WHEN NEW.acao IN ('criar','perfil') AND NOT ((NEW.setor='gerencia' AND NEW.tipo='individual') OR (NEW.setor IN ('delivery','salao','bar','sushi') AND NEW.tipo='sector_station')) THEN RAISE(ABORT,'perfil') END;
 SELECT CASE WHEN NEW.acao NOT IN ('criar','perfil') AND (NEW.setor IS NOT NULL OR NEW.tipo IS NOT NULL) THEN RAISE(ABORT,'campos') END;
 SELECT CASE WHEN NEW.acao IN ('criar','ativar') AND (NEW.email IS NULL OR length(NEW.email)>254 OR NEW.email!=lower(trim(NEW.email)) OR NEW.email NOT LIKE '%_@_%._%' OR NEW.email GLOB '*[ ,;<>]*' OR EXISTS(SELECT 1 FROM accounts WHERE email=NEW.email)) THEN RAISE(ABORT,'email') END;
 SELECT CASE WHEN NEW.acao NOT IN ('criar','ativar') AND NEW.email IS NOT NULL THEN RAISE(ABORT,'campos') END;
 SELECT CASE WHEN NEW.alvo='atendimento' AND NEW.acao NOT IN ('desativar','reativar','revogar') THEN RAISE(ABORT,'atendimento') END;
 SELECT CASE WHEN NEW.acao='ativar' AND NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.alvo AND status='pending_activation' AND email IS NULL) THEN RAISE(ABORT,'ativar') END;
 SELECT CASE WHEN NEW.acao='perfil' AND NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.alvo AND status!='blocked' AND (sector!=NEW.setor OR kind!=NEW.tipo)) THEN RAISE(ABORT,'perfil') END;
 SELECT CASE WHEN NEW.acao='desativar' AND NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.alvo AND status IN ('active','pending_activation')) THEN RAISE(ABORT,'desativar') END;
 SELECT CASE WHEN NEW.acao='reativar' AND NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.alvo AND status='blocked' AND (sector!='gerencia' OR kind='individual')) THEN RAISE(ABORT,'reativar') END;
 SELECT CASE WHEN NEW.acao='revogar' AND NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.alvo AND status='active') THEN RAISE(ABORT,'revogar') END;
 SELECT CASE WHEN NEW.acao IN ('mostrar','retirar') AND (NEW.modulo IS NULL OR NEW.modulo NOT IN ('delivery-os','entregas','salao','previsoes','gestao','relatorios','tata-os','caixa','academia','reservas','avaliacoes','equipe')) THEN RAISE(ABORT,'modulo') END;
 SELECT CASE WHEN NEW.acao='padrao' AND NEW.modulo IS NOT NULL AND NEW.modulo NOT IN ('delivery-os','entregas','salao','previsoes','gestao','relatorios','tata-os','caixa','academia','reservas','avaliacoes','equipe') THEN RAISE(ABORT,'modulo') END;
 SELECT CASE WHEN NEW.acao NOT IN ('mostrar','retirar','padrao') AND NEW.modulo IS NOT NULL THEN RAISE(ABORT,'campos') END;
 SELECT CASE WHEN NEW.acao='mostrar' AND NEW.modulo IN ('gestao','relatorios','caixa') AND NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.alvo AND sector='gerencia' AND kind='individual') THEN RAISE(ABORT,'gestao') END;
END;

CREATE TRIGGER acesso_eventos_aplica AFTER INSERT ON acesso_eventos BEGIN
 DELETE FROM firebase_sessions WHERE NEW.acao IN ('perfil','desativar','revogar') AND email=(SELECT email FROM accounts WHERE username=NEW.alvo);
 INSERT INTO accounts(username,sector,kind,status,email,session_version) SELECT NEW.alvo,NEW.setor,NEW.tipo,'active',NEW.email,1 WHERE NEW.acao='criar';
 UPDATE accounts SET email=NEW.email,status='active',session_version=session_version+1 WHERE NEW.acao='ativar' AND username=NEW.alvo;
 UPDATE accounts SET sector=NEW.setor,kind=NEW.tipo,session_version=session_version+1 WHERE NEW.acao='perfil' AND username=NEW.alvo;
 UPDATE accounts SET status='blocked',session_version=session_version+1 WHERE NEW.acao='desativar' AND username=NEW.alvo;
 UPDATE accounts SET status=CASE WHEN email IS NULL THEN 'pending_activation' ELSE 'active' END,session_version=session_version+1 WHERE NEW.acao='reativar' AND username=NEW.alvo;
 UPDATE accounts SET session_version=session_version+1 WHERE NEW.acao='revogar' AND username=NEW.alvo;
 DELETE FROM acesso_modulos WHERE username=NEW.alvo AND ((NEW.acao IN ('mostrar','retirar') AND modulo=NEW.modulo) OR (NEW.acao='padrao' AND (NEW.modulo IS NULL OR modulo=NEW.modulo)) OR (NEW.acao='perfil' AND NEW.setor!='gerencia' AND modulo IN ('gestao','relatorios','caixa')));
 INSERT INTO acesso_modulos(username,modulo,estado) SELECT NEW.alvo,NEW.modulo,NEW.acao WHERE NEW.acao IN ('mostrar','retirar');
END;

CREATE TRIGGER acesso_eventos_sem_alterar BEFORE UPDATE ON acesso_eventos BEGIN SELECT RAISE(ABORT,'append-only'); END;
CREATE TRIGGER acesso_eventos_sem_apagar BEFORE DELETE ON acesso_eventos BEGIN SELECT RAISE(ABORT,'append-only'); END;
