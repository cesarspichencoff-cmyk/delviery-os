package br.com.tata.entregas.ui

/**
 * O aplicativo está na tela agora? A [MainActivity] é a única tela, e a única
 * que escreve aqui. Quem lê é a atualização, que não mexe com ele à vista.
 */
internal object AppVisibility {
    @Volatile
    var visible: Boolean = false
}
