package br.com.tata.entregas.data

import android.content.ContentValues
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteException
import androidx.sqlite.db.SupportSQLiteDatabase
import java.io.File

/**
 * Abre o banco do aparelho; se o que está lá não for o desta versão, aproveita
 * o conteúdo em vez de travar.
 *
 * O Room recusa um banco de outra estrutura a cada abertura: o aplicativo não
 * abriria nunca mais, e a saída seria apagar os dados — com eles, a identidade
 * que a loja autorizou e os pontos que ainda não subiram. Nem toda versão que
 * foi para os celulares tem o código guardado, então a diferença, se houver, só
 * aparece aqui.
 *
 * O arquivo antigo nunca é apagado: fica ao lado, com outro nome.
 */
internal object LocalDatabaseRescue {
    private val TABLES = listOf("device_state", "term_ack", "gps_point", "outbox_event")
    private val SIDE_FILES = listOf("", "-wal", "-shm", "-journal")

    fun open(file: File, build: () -> EntregasDatabase): EntregasDatabase {
        val db = build()
        try {
            db.openHelper.writableDatabase
            return db
        } catch (_: IllegalStateException) {
            // É assim que o Room diz "estrutura diferente" e "versão sem migração".
            db.close()
        }
        val old = File(file.path + ".anterior-" + System.currentTimeMillis())
        SIDE_FILES.forEach { side -> File(file.path + side).renameTo(File(old.path + side)) }
        return build().also { copy(old, it.openHelper.writableDatabase) }
    }

    private fun copy(old: File, into: SupportSQLiteDatabase) {
        val from = try {
            SQLiteDatabase.openDatabase(old.path, null, SQLiteDatabase.OPEN_READWRITE)
        } catch (_: SQLiteException) {
            return
        }
        from.use {
            TABLES.forEach { table ->
                try {
                    copyTable(table, from, into)
                } catch (_: SQLiteException) {
                    // Tabela que não existe na versão antiga: não há o que trazer.
                }
            }
        }
    }

    /** Só as colunas que as duas versões têm. Linha que não cabe fica no arquivo antigo. */
    private fun copyTable(table: String, from: SQLiteDatabase, into: SupportSQLiteDatabase) {
        val known = into.query("PRAGMA table_info(`$table`)").use { c ->
            generateSequence { if (c.moveToNext()) c.getString(c.getColumnIndexOrThrow("name")) else null }.toSet()
        }
        from.rawQuery("SELECT * FROM `$table`", null).use { rows ->
            into.beginTransaction()
            try {
                while (rows.moveToNext()) {
                    into.insert(table, SQLiteDatabase.CONFLICT_IGNORE, rowOf(rows, known))
                }
                into.setTransactionSuccessful()
            } finally {
                into.endTransaction()
            }
        }
    }

    /** Número continua número: coordenada passada por texto perderia casas. */
    private fun rowOf(rows: Cursor, known: Set<String>) = ContentValues().apply {
        for (i in 0 until rows.columnCount) {
            val name = rows.getColumnName(i)
            if (name !in known) continue
            when (rows.getType(i)) {
                Cursor.FIELD_TYPE_NULL -> putNull(name)
                Cursor.FIELD_TYPE_INTEGER -> put(name, rows.getLong(i))
                Cursor.FIELD_TYPE_FLOAT -> put(name, rows.getDouble(i))
                Cursor.FIELD_TYPE_BLOB -> put(name, rows.getBlob(i))
                else -> put(name, rows.getString(i))
            }
        }
    }
}
