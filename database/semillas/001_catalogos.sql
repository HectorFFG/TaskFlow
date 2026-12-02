INSERT INTO roles (codigo, nombre) VALUES
    ('administrador', 'Administrador'), ('lider', 'Líder'), ('colaborador', 'Colaborador');
INSERT INTO estados (codigo, nombre, orden) VALUES
    ('pendiente', 'Pendiente', 1), ('en_proceso', 'En proceso', 2), ('finalizado', 'Finalizado', 3);
INSERT INTO prioridades (codigo, nombre, orden) VALUES
    ('baja', 'Baja', 1), ('media', 'Media', 2), ('alta', 'Alta', 3), ('urgente', 'Urgente', 4);
